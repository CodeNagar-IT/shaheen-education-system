import { randomUUID } from "node:crypto";

/**
 * Notification provider adapters.
 *
 * Every channel resolves to an adapter at call time based on environment
 * configuration. Adapters never throw — they return a DeliveryResult — so the
 * notification queue can record failures and retry without breaking the caller.
 */

export type Channel = "SMS" | "WHATSAPP" | "EMAIL";

export type OutboundMessage = {
  to: string;
  subject?: string;
  body: string;
  meta?: Record<string, string>;
};

export type DeliveryResult = {
  ok: boolean;
  provider: string;
  reference?: string;
  error?: string;
};

export interface NotificationAdapter {
  channel: Channel;
  provider: string;
  configured: boolean;
  send(message: OutboundMessage): Promise<DeliveryResult>;
}

export function normalisePhone(raw: string, defaultCountry = "92"): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `${defaultCountry}${digits.slice(1)}`;
  if (digits.length === 10) return `${defaultCountry}${digits}`;
  return digits;
}

function consoleAdapter(channel: Channel, reason?: string): NotificationAdapter {
  return {
    channel,
    provider: "console",
    configured: true,
    async send(message) {
      const reference = `console-${randomUUID()}`;
      console.info(
        `[notify:${channel}] → ${message.to} :: ${message.subject ?? ""} :: ${message.body.slice(0, 160)}`
      );
      return {
        ok: true,
        provider: "console",
        reference,
        error: reason ? `provider "${reason}" is not configured — message logged only` : undefined,
      };
    },
  };
}

async function postJson(
  url: string,
  payload: unknown,
  headers: Record<string, string>
): Promise<{ ok: boolean; status: number; body: unknown }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(payload),
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = await response.text().catch(() => null);
  }
  return { ok: response.ok, status: response.status, body };
}

function webhookAdapter(channel: Channel): NotificationAdapter {
  const url = process.env.NOTIFY_WEBHOOK_URL ?? "";
  return {
    channel,
    provider: "webhook",
    configured: Boolean(url),
    async send(message) {
      if (!url) return { ok: false, provider: "webhook", error: "NOTIFY_WEBHOOK_URL is not set" };
      try {
        const result = await postJson(
          url,
          { channel, to: message.to, subject: message.subject, body: message.body, meta: message.meta },
          { authorization: `Bearer ${process.env.NOTIFY_WEBHOOK_SECRET ?? ""}` }
        );
        const reference =
          result.body && typeof result.body === "object" && "id" in result.body
            ? String((result.body as { id: unknown }).id)
            : undefined;
        return result.ok
          ? { ok: true, provider: "webhook", reference }
          : { ok: false, provider: "webhook", error: `HTTP ${result.status}` };
      } catch (error) {
        return { ok: false, provider: "webhook", error: (error as Error).message };
      }
    },
  };
}

function twilioAdapter(channel: "SMS" | "WHATSAPP"): NotificationAdapter {
  const sid = process.env.TWILIO_ACCOUNT_SID ?? "";
  const token = process.env.TWILIO_AUTH_TOKEN ?? "";
  const from = channel === "SMS" ? process.env.TWILIO_SMS_FROM ?? "" : process.env.TWILIO_WHATSAPP_FROM ?? "";
  return {
    channel,
    provider: "twilio",
    configured: Boolean(sid && token && from),
    async send(message) {
      if (!sid || !token || !from) {
        return { ok: false, provider: "twilio", error: "Twilio credentials are incomplete" };
      }
      try {
        const to = channel === "WHATSAPP" ? `whatsapp:+${normalisePhone(message.to)}` : `+${normalisePhone(message.to)}`;
        const fromAddress = channel === "WHATSAPP" ? `whatsapp:${from}` : from;
        const body = new URLSearchParams({ To: to, From: fromAddress, Body: message.body });
        const response = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
          {
            method: "POST",
            headers: {
              authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
              "content-type": "application/x-www-form-urlencoded",
            },
            body,
          }
        );
        const payload = (await response.json().catch(() => ({}))) as { sid?: string; message?: string };
        return response.ok
          ? { ok: true, provider: "twilio", reference: payload.sid }
          : { ok: false, provider: "twilio", error: payload.message ?? `HTTP ${response.status}` };
      } catch (error) {
        return { ok: false, provider: "twilio", error: (error as Error).message };
      }
    },
  };
}

function metaWhatsappAdapter(): NotificationAdapter {
  const token = process.env.WHATSAPP_API_TOKEN ?? "";
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID ?? "";
  return {
    channel: "WHATSAPP",
    provider: "meta",
    configured: Boolean(token && phoneId),
    async send(message) {
      if (!token || !phoneId) {
        return { ok: false, provider: "meta", error: "WhatsApp Cloud API credentials are incomplete" };
      }
      try {
        const result = await postJson(
          `https://graph.facebook.com/v19.0/${phoneId}/messages`,
          {
            messaging_product: "whatsapp",
            to: normalisePhone(message.to),
            type: "text",
            text: { body: message.body },
          },
          { authorization: `Bearer ${token}` }
        );
        const id =
          result.body && typeof result.body === "object" && "messages" in result.body
            ? String(((result.body as { messages: { id: string }[] }).messages?.[0]?.id ?? ""))
            : undefined;
        return result.ok
          ? { ok: true, provider: "meta", reference: id }
          : { ok: false, provider: "meta", error: `HTTP ${result.status}` };
      } catch (error) {
        return { ok: false, provider: "meta", error: (error as Error).message };
      }
    },
  };
}

function resendAdapter(): NotificationAdapter {
  const apiKey = process.env.RESEND_API_KEY ?? "";
  const from = process.env.NOTIFY_EMAIL_FROM ?? "Shaheen Education System <no-reply@shaheen.edu.pk>";
  return {
    channel: "EMAIL",
    provider: "resend",
    configured: Boolean(apiKey),
    async send(message) {
      if (!apiKey) return { ok: false, provider: "resend", error: "RESEND_API_KEY is not set" };
      try {
        const result = await postJson(
          "https://api.resend.com/emails",
          { from, to: [message.to], subject: message.subject ?? "Shaheen Education System", text: message.body },
          { authorization: `Bearer ${apiKey}` }
        );
        const id =
          result.body && typeof result.body === "object" && "id" in result.body
            ? String((result.body as { id: unknown }).id)
            : undefined;
        return result.ok
          ? { ok: true, provider: "resend", reference: id }
          : { ok: false, provider: "resend", error: `HTTP ${result.status}` };
      } catch (error) {
        return { ok: false, provider: "resend", error: (error as Error).message };
      }
    },
  };
}

function smtpAdapter(): NotificationAdapter {
  const host = process.env.SMTP_HOST ?? "";
  const user = process.env.SMTP_USER ?? "";
  const pass = process.env.SMTP_PASSWORD ?? "";
  const port = Number(process.env.SMTP_PORT ?? 587);
  const from = process.env.NOTIFY_EMAIL_FROM ?? user;
  return {
    channel: "EMAIL",
    provider: "smtp",
    configured: Boolean(host && user && pass),
    async send(message) {
      if (!host || !user || !pass) {
        return { ok: false, provider: "smtp", error: "SMTP credentials are incomplete" };
      }
      try {
        const nodemailer = await import("nodemailer");
        const transport = nodemailer.createTransport({
          host,
          port,
          secure: process.env.SMTP_SECURE === "true" || port === 465,
          auth: { user, pass },
        });
        const info = await transport.sendMail({
          from,
          to: message.to,
          subject: message.subject ?? "Shaheen Education System",
          text: message.body,
        });
        return { ok: true, provider: "smtp", reference: info.messageId };
      } catch (error) {
        return { ok: false, provider: "smtp", error: (error as Error).message };
      }
    },
  };
}

/** Resolves the adapter configured for a channel, falling back to the console. */
export function adapterFor(channel: Channel): NotificationAdapter {
  if (channel === "SMS") {
    const provider = (process.env.NOTIFY_SMS_PROVIDER ?? "console").toLowerCase();
    if (provider === "twilio") return twilioAdapter("SMS");
    if (provider === "custom" || provider === "webhook") return webhookAdapter("SMS");
    return consoleAdapter("SMS", provider);
  }

  if (channel === "WHATSAPP") {
    const provider = (process.env.NOTIFY_WHATSAPP_PROVIDER ?? "console").toLowerCase();
    if (provider === "meta") return metaWhatsappAdapter();
    if (provider === "twilio") return twilioAdapter("WHATSAPP");
    if (provider === "custom" || provider === "webhook") return webhookAdapter("WHATSAPP");
    return consoleAdapter("WHATSAPP", provider);
  }

  const provider = (process.env.NOTIFY_EMAIL_PROVIDER ?? "console").toLowerCase();
  if (provider === "resend") return resendAdapter();
  if (provider === "smtp") return smtpAdapter();
  if (provider === "custom" || provider === "webhook") return webhookAdapter("EMAIL");
  return consoleAdapter("EMAIL", provider);
}

export type ChannelStatus = {
  channel: Channel;
  provider: string;
  configured: boolean;
  available: { provider: string; ready: boolean }[];
};

/** Used by the notifications dashboard to show what is live. */
export function channelStatuses(): ChannelStatus[] {
  const emailCandidates = [
    { provider: "resend", ready: Boolean(process.env.RESEND_API_KEY) },
    { provider: "smtp", ready: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER) },
    { provider: "webhook", ready: Boolean(process.env.NOTIFY_WEBHOOK_URL) },
    { provider: "console", ready: true },
  ];
  const smsCandidates = [
    { provider: "twilio", ready: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) },
    { provider: "webhook", ready: Boolean(process.env.NOTIFY_WEBHOOK_URL) },
    { provider: "console", ready: true },
  ];
  const whatsappCandidates = [
    { provider: "meta", ready: Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) },
    { provider: "twilio", ready: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_WHATSAPP_FROM) },
    { provider: "webhook", ready: Boolean(process.env.NOTIFY_WEBHOOK_URL) },
    { provider: "console", ready: true },
  ];

  return [
    {
      channel: "SMS",
      provider: process.env.NOTIFY_SMS_PROVIDER ?? "console",
      configured: adapterFor("SMS").configured,
      available: smsCandidates,
    },
    {
      channel: "WHATSAPP",
      provider: process.env.NOTIFY_WHATSAPP_PROVIDER ?? "console",
      configured: adapterFor("WHATSAPP").configured,
      available: whatsappCandidates,
    },
    {
      channel: "EMAIL",
      provider: process.env.NOTIFY_EMAIL_PROVIDER ?? "console",
      configured: adapterFor("EMAIL").configured,
      available: emailCandidates,
    },
  ];
}
