/** Where customers send a direct bank transfer. Keep in step with the API's
 * order emails (momen-api src/notifications/bank-transfer.ts). */
export const BANK_TRANSFER = {
  bank: "Moniepoint",
  accountName: "MOMEN Clothings",
  accountNumber: "8147441749",
} as const;
