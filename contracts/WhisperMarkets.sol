// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// @notice Converts a USDC payout into the stock token at the official open.
/// On Base mainnet this routes through a DEX; on Base Sepolia it is a disclosed
/// fixed-price desk holding a B20 mirror token.
interface IStockRouter {
    function buyStock(address stock, uint256 usdcIn, uint256 refPrice1e8, address to)
        external
        returns (uint256 stockOut);
}

/// @title Whisper: earnings-night gap markets for tokenized stocks
/// @notice One market per earnings report. Traders split a USDC pool across
/// buckets of the close-to-next-open move. The result is posted with evidence
/// and a bond, can be disputed, and pays the winning bucket pro rata.
/// Delayed reports extend the market; missing reports refund everyone.
contract WhisperMarkets is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ------------------------------------------------------------------
    // Types
    // ------------------------------------------------------------------

    enum Status {
        None,
        Open, // taking positions until `cutoff`
        Proposed, // a result is posted, dispute window running
        Disputed, // waiting for the arbiter
        Resolved, // winning bucket final, claims open
        Refunding // report never came, or nobody backed the winning bucket
    }

    struct Market {
        // static
        address stock; // B20 tokenized stock (e.g. AVGOc)
        uint64 cutoff; // positions close (before the report)
        uint64 reportBy; // latest acceptable SEC acceptance time
        uint64 settleBy; // after this with no proposal, anyone may refund
        uint8 extensions; // times the report window was moved
        Status status;
        uint8 winner; // winning bucket index (valid when Resolved)
        uint16 feeBps;
        int32[] edges; // ascending bucket edges in bps of move; buckets = edges.length + 1
        string ticker;
        // pools
        uint256 total;
        uint256[] pools;
        // result
        Proposal proposal;
    }

    struct Proposal {
        address proposer;
        uint64 proposedAt;
        uint64 reportAcceptedAt; // SEC EDGAR acceptanceDateTime of the 8-K (Item 2.02)
        bytes32 accession; // EDGAR accession number, packed
        uint128 prevClose1e8; // official regular-session close before the report
        uint128 open1e8; // official opening price of the next session
        string evidenceURI; // links to the filing and two price sources
        // dispute
        uint128 bondPaid; // bond locked by the proposer (and matched by a disputer)
        address disputer;
        uint128 altPrevClose1e8;
        uint128 altOpen1e8;
    }

    // ------------------------------------------------------------------
    // Config
    // ------------------------------------------------------------------

    IERC20 public immutable usdc;
    address public arbiter;
    address public feeSink;
    IStockRouter public stockRouter;
    uint256 public bond; // USDC bond for proposing or disputing
    uint64 public disputeWindow; // seconds
    uint256 public constant MIN_STAKE = 1e5; // 0.10 USDC

    uint256 public marketCount;
    mapping(uint256 => Market) internal _m;
    mapping(uint256 => mapping(address => mapping(uint8 => uint256))) public stakeOf;
    mapping(uint256 => mapping(address => bool)) public claimed;

    // ------------------------------------------------------------------
    // Events
    // ------------------------------------------------------------------

    event MarketCreated(uint256 indexed id, string ticker, address stock, uint64 cutoff, uint64 reportBy, int32[] edges);
    event Positioned(uint256 indexed id, address indexed user, uint8 bucket, uint256 amount, uint256 bucketPool, uint256 total);
    event ReportDelayed(uint256 indexed id, uint64 newCutoff, uint64 newReportBy, string reason);
    event ResultProposed(
        uint256 indexed id,
        address indexed proposer,
        bytes32 accession,
        uint64 reportAcceptedAt,
        uint128 prevClose1e8,
        uint128 open1e8,
        int256 moveBps,
        uint8 bucket,
        string evidenceURI
    );
    event ResultDisputed(uint256 indexed id, address indexed disputer, uint128 altPrevClose1e8, uint128 altOpen1e8, uint8 altBucket);
    event DisputeRuled(uint256 indexed id, bool proposerRight, uint8 bucket);
    event Resolved(uint256 indexed id, uint8 bucket, int256 moveBps);
    event RefundsOpened(uint256 indexed id, string reason);
    event Claimed(uint256 indexed id, address indexed user, uint256 usdcOut, uint256 stockOut);

    // ------------------------------------------------------------------
    // Errors
    // ------------------------------------------------------------------

    error BadParams();
    error WrongStatus(Status have);
    error TooLate();
    error TooEarly();
    error NotArbiter();
    error NothingToClaim();

    constructor(IERC20 usdc_, address arbiter_, address feeSink_, uint256 bond_, uint64 disputeWindow_)
        Ownable(msg.sender)
    {
        usdc = usdc_;
        arbiter = arbiter_;
        feeSink = feeSink_;
        bond = bond_;
        disputeWindow = disputeWindow_;
    }

    // ------------------------------------------------------------------
    // Admin
    // ------------------------------------------------------------------

    function setArbiter(address a) external onlyOwner {
        arbiter = a;
    }

    function setFeeSink(address s) external onlyOwner {
        feeSink = s;
    }

    function setStockRouter(IStockRouter r) external onlyOwner {
        stockRouter = r;
    }

    function setBond(uint256 b, uint64 w) external onlyOwner {
        if (w < 5 minutes) revert BadParams();
        bond = b;
        disputeWindow = w;
    }

    /// @param edges ascending move thresholds in bps, e.g. [-800,-400,0,400,800]
    function createMarket(
        string calldata ticker,
        address stock,
        uint64 cutoff,
        uint64 reportBy,
        uint64 settleBy,
        int32[] calldata edges,
        uint16 feeBps
    ) external onlyOwner returns (uint256 id) {
        if (edges.length == 0 || edges.length > 15) revert BadParams();
        if (!(block.timestamp < cutoff && cutoff < reportBy && reportBy < settleBy)) revert BadParams();
        if (feeBps > 500) revert BadParams();
        for (uint256 i = 1; i < edges.length; i++) {
            if (edges[i] <= edges[i - 1]) revert BadParams();
        }
        id = ++marketCount;
        Market storage m = _m[id];
        m.ticker = ticker;
        m.stock = stock;
        m.cutoff = cutoff;
        m.reportBy = reportBy;
        m.settleBy = settleBy;
        m.edges = edges;
        m.feeBps = feeBps;
        m.status = Status.Open;
        m.pools = new uint256[](edges.length + 1);
        emit MarketCreated(id, ticker, stock, cutoff, reportBy, edges);
    }

    /// @notice The company moved its report date. Only before any result is posted,
    /// at most twice, and positions stay open until the new cutoff.
    function delayReport(uint256 id, uint64 newCutoff, uint64 newReportBy, uint64 newSettleBy, string calldata reason)
        external
        onlyOwner
    {
        Market storage m = _m[id];
        if (m.status != Status.Open) revert WrongStatus(m.status);
        if (m.extensions >= 2) revert BadParams();
        if (!(newCutoff >= m.cutoff && newCutoff < newReportBy && newReportBy < newSettleBy)) revert BadParams();
        m.cutoff = newCutoff;
        m.reportBy = newReportBy;
        m.settleBy = newSettleBy;
        m.extensions++;
        emit ReportDelayed(id, newCutoff, newReportBy, reason);
    }

    // ------------------------------------------------------------------
    // Trading
    // ------------------------------------------------------------------

    function position(uint256 id, uint8 bucket, uint256 amount) external nonReentrant {
        Market storage m = _m[id];
        if (m.status != Status.Open) revert WrongStatus(m.status);
        if (block.timestamp >= m.cutoff) revert TooLate();
        if (bucket >= m.pools.length || amount < MIN_STAKE) revert BadParams();
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        stakeOf[id][msg.sender][bucket] += amount;
        m.pools[bucket] += amount;
        m.total += amount;
        emit Positioned(id, msg.sender, bucket, amount, m.pools[bucket], m.total);
    }

    // ------------------------------------------------------------------
    // Resolution
    // ------------------------------------------------------------------

    /// @notice Post the result with evidence and a bond. Anyone can propose.
    function propose(
        uint256 id,
        bytes32 accession,
        uint64 reportAcceptedAt,
        uint128 prevClose1e8,
        uint128 open1e8,
        string calldata evidenceURI
    ) external nonReentrant {
        Market storage m = _m[id];
        if (m.status != Status.Open) revert WrongStatus(m.status);
        if (block.timestamp < m.cutoff) revert TooEarly();
        if (block.timestamp >= m.settleBy) revert TooLate();
        // the filing must land after positions closed and before the deadline
        if (reportAcceptedAt < m.cutoff || reportAcceptedAt > m.reportBy || reportAcceptedAt > block.timestamp) {
            revert BadParams();
        }
        if (prevClose1e8 == 0 || open1e8 == 0 || accession == bytes32(0)) revert BadParams();

        uint256 b_ = bond;
        usdc.safeTransferFrom(msg.sender, address(this), b_);
        m.proposal = Proposal({
            proposer: msg.sender,
            proposedAt: uint64(block.timestamp),
            reportAcceptedAt: reportAcceptedAt,
            accession: accession,
            prevClose1e8: prevClose1e8,
            open1e8: open1e8,
            evidenceURI: evidenceURI,
            bondPaid: uint128(b_),
            disputer: address(0),
            altPrevClose1e8: 0,
            altOpen1e8: 0
        });
        m.status = Status.Proposed;
        int256 mv = moveBps(prevClose1e8, open1e8);
        emit ResultProposed(
            id, msg.sender, accession, reportAcceptedAt, prevClose1e8, open1e8, mv, bucketFor(id, mv), evidenceURI
        );
    }

    /// @notice Challenge a posted result inside the window, with an equal bond
    /// and the prices you believe are correct.
    function dispute(uint256 id, uint128 altPrevClose1e8, uint128 altOpen1e8) external nonReentrant {
        Market storage m = _m[id];
        if (m.status != Status.Proposed) revert WrongStatus(m.status);
        if (block.timestamp >= m.proposal.proposedAt + disputeWindow) revert TooLate();
        if (altPrevClose1e8 == 0 || altOpen1e8 == 0) revert BadParams();
        usdc.safeTransferFrom(msg.sender, address(this), m.proposal.bondPaid);
        m.proposal.disputer = msg.sender;
        m.proposal.altPrevClose1e8 = altPrevClose1e8;
        m.proposal.altOpen1e8 = altOpen1e8;
        m.status = Status.Disputed;
        emit ResultDisputed(id, msg.sender, altPrevClose1e8, altOpen1e8, bucketFor(id, moveBps(altPrevClose1e8, altOpen1e8)));
    }

    /// @notice Arbiter rules on a dispute. The side that was wrong loses its bond
    /// to the side that was right. If neither price set is right, the arbiter
    /// sends the market to refunds and both bonds are returned.
    function rule(uint256 id, bool proposerRight, bool voidMarket) external nonReentrant {
        if (msg.sender != arbiter) revert NotArbiter();
        Market storage m = _m[id];
        if (m.status != Status.Disputed) revert WrongStatus(m.status);
        Proposal storage p = m.proposal;
        if (voidMarket) {
            usdc.safeTransfer(p.proposer, p.bondPaid);
            usdc.safeTransfer(p.disputer, p.bondPaid);
            _openRefunds(id, "arbiter voided result");
            return;
        }
        int256 mv;
        if (proposerRight) {
            usdc.safeTransfer(p.proposer, uint256(p.bondPaid) * 2);
            mv = moveBps(p.prevClose1e8, p.open1e8);
        } else {
            usdc.safeTransfer(p.disputer, uint256(p.bondPaid) * 2);
            p.prevClose1e8 = p.altPrevClose1e8;
            p.open1e8 = p.altOpen1e8;
            mv = moveBps(p.prevClose1e8, p.open1e8);
        }
        uint8 b = bucketFor(id, mv);
        emit DisputeRuled(id, proposerRight, b);
        _resolve(id, b, mv);
    }

    /// @notice After an undisputed window, anyone finalizes; proposer gets the bond back.
    function finalize(uint256 id) external nonReentrant {
        Market storage m = _m[id];
        if (m.status != Status.Proposed) revert WrongStatus(m.status);
        if (block.timestamp < m.proposal.proposedAt + disputeWindow) revert TooEarly();
        usdc.safeTransfer(m.proposal.proposer, m.proposal.bondPaid);
        int256 mv = moveBps(m.proposal.prevClose1e8, m.proposal.open1e8);
        _resolve(id, bucketFor(id, mv), mv);
    }

    /// @notice Nobody posted a result in time (the report never came). Anyone can open refunds.
    function refundIfNoReport(uint256 id) external {
        Market storage m = _m[id];
        if (m.status != Status.Open) revert WrongStatus(m.status);
        if (block.timestamp < m.settleBy) revert TooEarly();
        _openRefunds(id, "no report in window");
    }

    function _resolve(uint256 id, uint8 b, int256 mv) internal {
        Market storage m = _m[id];
        if (m.pools[b] == 0) {
            _openRefunds(id, "nobody backed the winning bucket");
            return;
        }
        m.winner = b;
        m.status = Status.Resolved;
        uint256 fee = (m.total - m.pools[b]) * m.feeBps / 10_000; // fee only on losing money
        if (fee > 0) {
            m.total -= fee;
            usdc.safeTransfer(feeSink, fee);
        }
        emit Resolved(id, b, mv);
    }

    function _openRefunds(uint256 id, string memory reason) internal {
        _m[id].status = Status.Refunding;
        emit RefundsOpened(id, reason);
    }

    // ------------------------------------------------------------------
    // Claims
    // ------------------------------------------------------------------

    function claimable(uint256 id, address user) public view returns (uint256) {
        Market storage m = _m[id];
        if (claimed[id][user]) return 0;
        if (m.status == Status.Resolved) {
            uint256 s = stakeOf[id][user][m.winner];
            return s == 0 ? 0 : s * m.total / m.pools[m.winner];
        }
        if (m.status == Status.Refunding) {
            uint256 sum;
            for (uint8 i = 0; i < m.pools.length; i++) {
                sum += stakeOf[id][user][i];
            }
            return sum;
        }
        return 0;
    }

    function claim(uint256 id) external nonReentrant returns (uint256 out) {
        out = claimable(id, msg.sender);
        if (out == 0) revert NothingToClaim();
        claimed[id][msg.sender] = true;
        usdc.safeTransfer(msg.sender, out);
        emit Claimed(id, msg.sender, out, 0);
    }

    /// @notice Take winnings as the stock itself, bought at the official open price.
    function claimInStock(uint256 id) external nonReentrant returns (uint256 stockOut) {
        Market storage m = _m[id];
        if (m.status != Status.Resolved) revert WrongStatus(m.status);
        uint256 out = claimable(id, msg.sender);
        if (out == 0) revert NothingToClaim();
        claimed[id][msg.sender] = true;
        usdc.forceApprove(address(stockRouter), out);
        stockOut = stockRouter.buyStock(m.stock, out, m.proposal.open1e8, msg.sender);
        emit Claimed(id, msg.sender, out, stockOut);
    }

    // ------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------

    function moveBps(uint128 prevClose1e8, uint128 open1e8) public pure returns (int256) {
        return (int256(uint256(open1e8)) - int256(uint256(prevClose1e8))) * 10_000 / int256(uint256(prevClose1e8));
    }

    /// @notice Bucket i covers [edges[i-1], edges[i]); bucket 0 is below edges[0].
    function bucketFor(uint256 id, int256 mv) public view returns (uint8) {
        int32[] storage e = _m[id].edges;
        uint8 i = 0;
        while (i < e.length && mv >= e[i]) i++;
        return i;
    }

    /// @notice The crowd's implied absolute move in bps: pool-weighted bucket midpoints.
    /// Tail buckets use the edge plus half the neighbouring bucket width.
    function impliedMoveBps(uint256 id) external view returns (uint256) {
        Market storage m = _m[id];
        if (m.total == 0) return 0;
        int32[] storage e = m.edges;
        uint256 acc;
        for (uint256 i = 0; i < m.pools.length; i++) {
            int256 mid;
            if (e.length == 1) {
                mid = i == 0 ? int256(e[0]) - 200 : int256(e[0]) + 200;
            } else if (i == 0) {
                mid = int256(e[0]) - (int256(e[1]) - int256(e[0])) / 2;
            } else if (i == e.length) {
                mid = int256(e[i - 1]) + (int256(e[i - 1]) - int256(e[i - 2])) / 2;
            } else {
                mid = (int256(e[i - 1]) + int256(e[i])) / 2;
            }
            uint256 absMid = uint256(mid < 0 ? -mid : mid);
            acc += absMid * m.pools[i];
        }
        return acc / m.total;
    }

    function getMarket(uint256 id)
        external
        view
        returns (
            string memory ticker,
            address stock,
            uint64 cutoff,
            uint64 reportBy,
            uint64 settleBy,
            Status status,
            uint8 winner,
            int32[] memory edges,
            uint256[] memory pools,
            uint256 total,
            uint16 feeBps,
            uint8 extensions
        )
    {
        Market storage m = _m[id];
        return (
            m.ticker, m.stock, m.cutoff, m.reportBy, m.settleBy, m.status, m.winner, m.edges, m.pools, m.total, m.feeBps,
            m.extensions
        );
    }

    function getProposal(uint256 id) external view returns (Proposal memory) {
        return _m[id].proposal;
    }

    function positionsOf(uint256 id, address user) external view returns (uint256[] memory s) {
        uint256 n = _m[id].pools.length;
        s = new uint256[](n);
        for (uint8 i = 0; i < n; i++) {
            s[i] = stakeOf[id][user][uint8(i)];
        }
    }
}
