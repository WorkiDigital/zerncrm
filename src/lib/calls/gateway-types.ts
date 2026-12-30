/** Estado de uma ligação no gateway do WhatsApp não oficial. */
export interface GatewayCallState {
  id: string;
  status: 'offering' | 'ringing' | 'connecting' | 'active' | 'ended';
  endReason: string | null;
  error: string | null;
}
