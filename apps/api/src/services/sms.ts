/** SMS channel. No provider yet (Twilio/Telnyx with A2P 10DLC, or an Android gateway — pending decision).
 *  Until one is wired in, customers who pick SMS get their messages through the next available channel. */
export const smsReady = (_t: { id: string }) => false;

export async function sendSms(_t: { id: string }, _toE164: string, _body: string): Promise<{ id?: string }> {
  throw new Error("SMS aún no está configurado");
}
