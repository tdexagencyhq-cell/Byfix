import type { OtpSender } from "../otp";
import { getWhatsAppClient, type WhatsAppClient } from "./client";

/** Sends the check-in OTP through the Authentication template `byfix_kod`. The code is never stored or logged. */
export class WhatsAppOtpSender implements OtpSender {
  constructor(private readonly client?: WhatsAppClient) {}
  async sendCode(phone: string, code: string): Promise<void> {
    await (this.client ?? getWhatsAppClient()).sendTemplate(phone, "byfix_kod", "ms", [code]);
  }
}
