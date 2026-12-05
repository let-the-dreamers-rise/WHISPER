// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Pays gas for Whisper users (ERC-4337, EntryPoint v0.6, the version Coinbase Smart Wallet uses).
// No off-chain signer and no API key: the contract itself reads each user operation and only
// sponsors it if every call goes to Whisper's own contracts (test USDC, markets, stock desk)
// with no ETH attached, under a per-operation gas cap. Everything it checks is immutable, so
// validation touches no storage and the paymaster needs no stake.

struct UserOperation {
    address sender;
    uint256 nonce;
    bytes initCode;
    bytes callData;
    uint256 callGasLimit;
    uint256 verificationGasLimit;
    uint256 preVerificationGas;
    uint256 maxFeePerGas;
    uint256 maxPriorityFeePerGas;
    bytes paymasterAndData;
    bytes signature;
}

interface IEntryPointV06 {
    function depositTo(address account) external payable;
    function withdrawTo(address payable to, uint256 amount) external;
    function balanceOf(address account) external view returns (uint256);
}

contract WhisperPaymaster {
    struct Call {
        address target;
        uint256 value;
        bytes data;
    }

    // Coinbase Smart Wallet entry points
    bytes4 private constant EXECUTE = bytes4(keccak256("execute(address,uint256,bytes)"));
    bytes4 private constant EXECUTE_BATCH = bytes4(keccak256("executeBatch((address,uint256,bytes)[])"));

    IEntryPointV06 public immutable entryPoint;
    address public immutable usdc;
    address public immutable markets;
    address public immutable desk;
    address public immutable owner;
    uint256 public immutable maxCostPerOp;

    error NotEntryPoint();
    error NotOwner();
    error NotWhisperCall();
    error TooExpensive();

    constructor(IEntryPointV06 entryPoint_, address usdc_, address markets_, address desk_, uint256 maxCostPerOp_) {
        entryPoint = entryPoint_;
        usdc = usdc_;
        markets = markets_;
        desk = desk_;
        maxCostPerOp = maxCostPerOp_;
        owner = msg.sender;
    }

    /// True if every call in a smart-wallet callData goes to a Whisper contract with no ETH.
    function isWhisperOnly(bytes calldata callData) public view returns (bool) {
        if (callData.length < 4) return false;
        bytes4 sel = bytes4(callData[:4]);
        if (sel == EXECUTE) {
            (address target, uint256 value,) = abi.decode(callData[4:], (address, uint256, bytes));
            return value == 0 && _allowed(target);
        }
        if (sel == EXECUTE_BATCH) {
            Call[] memory calls = abi.decode(callData[4:], (Call[]));
            if (calls.length == 0) return false;
            for (uint256 i; i < calls.length; ++i) {
                if (calls[i].value != 0 || !_allowed(calls[i].target)) return false;
            }
            return true;
        }
        return false;
    }

    function _allowed(address t) private view returns (bool) {
        return t == usdc || t == markets || t == desk;
    }

    function validatePaymasterUserOp(UserOperation calldata op, bytes32, uint256 maxCost)
        external
        view
        returns (bytes memory context, uint256 validationData)
    {
        if (msg.sender != address(entryPoint)) revert NotEntryPoint();
        if (maxCost > maxCostPerOp) revert TooExpensive();
        if (!isWhisperOnly(op.callData)) revert NotWhisperCall();
        return ("", 0);
    }

    function postOp(uint8, bytes calldata, uint256) external view {
        if (msg.sender != address(entryPoint)) revert NotEntryPoint();
    }

    function deposit() external payable {
        entryPoint.depositTo{value: msg.value}(address(this));
    }

    function withdraw(address payable to, uint256 amount) external {
        if (msg.sender != owner) revert NotOwner();
        entryPoint.withdrawTo(to, amount);
    }

    function balance() external view returns (uint256) {
        return entryPoint.balanceOf(address(this));
    }
}
