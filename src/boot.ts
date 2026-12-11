// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

// The chart bundle is the large download. Start it immediately, and in the
// xApp paint the trade form from the smaller panel chunk without waiting for it.
if (document.documentElement.classList.contains('xapp')) {
  // Paint Trade before the chart bundle shares the connection.
  void import('./xapp-boot')
    .then((mod) => { mod.startXappTrade(); })
    .finally(() => {
      document.documentElement.classList.remove('xapp-hold-font');
      void import('./main');
    });
} else {
  void import('./main');
}
