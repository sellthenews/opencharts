// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { preloadBookSnapshot } from './dex/market-snapshot';
import { holdLiveBookForShell } from './sources/candle-priority';

// The chart bundle is the large download. Start it immediately, and in the
// xApp paint the trade form from the smaller panel chunk without waiting for it.
// The default price is the published book snapshot. Start it here so it is not
// stuck behind main.js, the chart library, and the font.
preloadBookSnapshot();
if (document.documentElement.classList.contains('xapp')) {
  holdLiveBookForShell();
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
