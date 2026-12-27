// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface IMockFlashLoanReceiver {
    function executeOperation(address asset, uint256 amount, uint256 premium, address initiator, bytes calldata params)
        external
        returns (bool);
}

contract MockFlashToken is ERC20 {
    address public callbackFrom;
    address public callbackTo;
    address public callbackTarget;
    bytes public callbackData;
    bool public callbackAttempted;
    bool public callbackBlocked;

    constructor() ERC20("Mock Flash Asset", "MFA") {}

    function mint(address to, uint256 amount) external { _mint(to, amount); }

    /// @dev Test-only hook to attempt reentry during the Pool's repayment transfer.
    function setTransferFromCallback(address from, address to, address target, bytes calldata data) external {
        callbackFrom = from;
        callbackTo = to;
        callbackTarget = target;
        callbackData = data;
        callbackAttempted = false;
        callbackBlocked = false;
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        if (
            from == callbackFrom && to == callbackTo && callbackTarget != address(0)
                && !callbackAttempted
        ) {
            callbackAttempted = true;
            (bool success,) = callbackTarget.call(callbackData);
            callbackBlocked = !success;
        }
        return super.transferFrom(from, to, value);
    }
}

contract MockPoolAddressesProvider {
    address private immutable _pool;
    constructor(address pool_) { _pool = pool_; }
    function getPool() external view returns (address) { return _pool; }
}

contract MockAavePool {
    using SafeERC20 for IERC20;
    uint256 public immutable premium;
    bool public skipRepayment;

    address public callbackAssetOverride;
    uint256 public callbackAmountOverride;
    address public callbackInitiatorOverride;
    bytes public callbackParamsOverride;
    bool public useCallbackParamsOverride;

    constructor(uint256 premium_) { premium = premium_; }

    function setSkipRepayment(bool skip) external {
        skipRepayment = skip;
    }

    /// @dev Test-only controls for simulating malformed lender callbacks.
    function setCallbackOverrides(
        address asset_,
        uint256 amount_,
        address initiator_,
        bytes calldata params_,
        bool useParamsOverride_
    ) external {
        callbackAssetOverride = asset_;
        callbackAmountOverride = amount_;
        callbackInitiatorOverride = initiator_;
        callbackParamsOverride = params_;
        useCallbackParamsOverride = useParamsOverride_;
    }

    function flashLoanSimple(address receiver, address asset, uint256 amount, bytes calldata params, uint16)
        external
    {
        IERC20(asset).safeTransfer(receiver, amount);

        address callbackAsset = callbackAssetOverride == address(0) ? asset : callbackAssetOverride;
        uint256 callbackAmount = callbackAmountOverride == 0 ? amount : callbackAmountOverride;
        address callbackInitiator =
            callbackInitiatorOverride == address(0) ? msg.sender : callbackInitiatorOverride;

        bytes memory callbackParams;
        if (useCallbackParamsOverride) {
            callbackParams = callbackParamsOverride;
        } else {
            callbackParams = params;
        }

        bool ok = IMockFlashLoanReceiver(receiver).executeOperation(
            callbackAsset, callbackAmount, premium, callbackInitiator, callbackParams
        );
        require(ok, "CALLBACK_FAILED");
        if (!skipRepayment) {
            IERC20(asset).safeTransferFrom(receiver, address(this), amount + premium);
        }
    }
}

contract MockStrategyExecutor {
    using SafeERC20 for IERC20;
    uint256 public immutable extraReturn;
    bool public shouldRevert;
    address public callbackTarget;
    bytes public callbackData;
    bool public callbackAttempted;
    bool public callbackBlocked;

    constructor(uint256 extraReturn_) { extraReturn = extraReturn_; }

    function setShouldRevert(bool value) external {
        shouldRevert = value;
    }

    /// @dev Test-only callback used to simulate a nested flash-loan attempt.
    function setExecutionCallback(address target, bytes calldata data) external {
        callbackTarget = target;
        callbackData = data;
        callbackAttempted = false;
        callbackBlocked = false;
    }

    function execute(address asset, uint256 amount, bytes calldata) external {
        if (shouldRevert) revert("MOCK_EXECUTOR_REVERT");

        if (callbackTarget != address(0) && !callbackAttempted) {
            callbackAttempted = true;
            (bool success,) = callbackTarget.call(callbackData);
            callbackBlocked = !success;
        }

        IERC20 token = IERC20(asset);
        token.safeTransferFrom(msg.sender, address(this), amount);
        token.safeTransfer(msg.sender, amount + extraReturn);
    }
}
