// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20, IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IStockRouter} from "./WhisperMarkets.sol";

/// @notice Testnet desk that sells mirror stock at the official opening price Whisper settled on.
/// Disclosed simulation: on Base mainnet this is replaced by a DEX route for the real Coinbase token.
contract StockDesk is IStockRouter, Ownable {
    using SafeERC20 for IERC20;

    IERC20 public immutable usdc;
    address public markets;

    event Sold(address indexed stock, address indexed to, uint256 usdcIn, uint256 stockOut, uint256 price1e8);

    constructor(IERC20 usdc_, address markets_) Ownable(msg.sender) {
        usdc = usdc_;
        markets = markets_;
    }

    function setMarkets(address m) external onlyOwner {
        markets = m;
    }

    function buyStock(address stock, uint256 usdcIn, uint256 refPrice1e8, address to)
        external
        returns (uint256 stockOut)
    {
        require(msg.sender == markets, "only markets");
        require(refPrice1e8 > 0, "price");
        usdc.safeTransferFrom(msg.sender, address(this), usdcIn);
        uint8 sd = IERC20Metadata(stock).decimals();
        // usdc has 6 decimals; price has 8
        stockOut = usdcIn * (10 ** sd) * 1e8 / (refPrice1e8 * 1e6);
        IERC20(stock).safeTransfer(to, stockOut);
        emit Sold(stock, to, usdcIn, stockOut, refPrice1e8);
    }

    function sweep(IERC20 t, address to, uint256 amt) external onlyOwner {
        t.safeTransfer(to, amt);
    }
}
