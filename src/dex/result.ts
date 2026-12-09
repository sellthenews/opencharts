// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** Plain-language ledger result. Unknown codes keep the code so nothing is invented. */
export function engineReason(code: string | null | undefined): string {
  switch (code) {
    case 'tesSUCCESS':
      return 'The transaction succeeded.';
    case 'tecPATH_PARTIAL':
      return 'The path could only fill part of the amount, so the transaction did not complete.';
    case 'tecUNFUNDED_OFFER':
      return 'The offer was not funded. The account did not have enough of what it was selling.';
    case 'tecNO_LINE':
      return 'There is no trust line for this token. Add the token, then try the swap again.';
    case 'tecINSUF_RESERVE':
      return 'This would drop the account under its XRP reserve. Free some XRP, or remove an object you no longer need.';
    case 'tefPAST_SEQ':
      return 'The transaction expired before the ledger applied it. Submit it again.';
    default:
      return code ? `The ledger returned ${code}.` : 'Submitted. The result is not in a validated ledger yet.';
  }
}
