// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Testnet-only USDC stand-in with a rate-limited faucet. No value.
contract TestUSDC is ERC20 {
    uint256 public constant DRIP = 100e6; // 100 test USDC
    uint256 public constant COOLDOWN = 12 hours;
    mapping(address => uint256) public lastDrip;

    constructor() ERC20("Whisper Test USDC", "tUSDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function faucet() external {
        require(block.timestamp >= lastDrip[msg.sender] + COOLDOWN, "cooldown");
        lastDrip[msg.sender] = block.timestamp;
        _mint(msg.sender, DRIP);
    }

    /// @dev test helper; the deployed faucet is the only public mint path besides this owner-less helper in tests
    function mintForTests(address to, uint256 amt) external {
        require(block.chainid == 31337, "local only");
        _mint(to, amt);
    }
}
