// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Local-test stand-in for a B20 tokenized stock (8 decimals, like Coinbase's).
/// On Base Sepolia the deploy script creates a real B20 Asset via the factory precompile instead.
contract MirrorStock is ERC20 {
    constructor(string memory n, string memory s, address to, uint256 amt) ERC20(n, s) {
        _mint(to, amt);
    }

    function decimals() public pure override returns (uint8) {
        return 8;
    }
}
