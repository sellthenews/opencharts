// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * WalletConnect (Reown) always requires a project id from cloud.reown.com.
 * That id is not a paid API secret, but this build does not ship one, so the
 * client stays out of the bundle. Set both to turn the button on in a later build.
 */
export const WALLETCONNECT_ENABLED = false;
export const WALLETCONNECT_PROJECT_ID = '';
