// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Owner and arbiter of WhisperMarkets. Every admin action and every dispute ruling
// is queued in public and can only execute after the delay, so anyone watching
// can see it coming (and exit or object) before it takes effect.
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

contract WhisperTimelock is TimelockController {
    constructor(uint256 minDelay, address[] memory proposers, address[] memory executors)
        TimelockController(minDelay, proposers, executors, address(0))
    {}
}
