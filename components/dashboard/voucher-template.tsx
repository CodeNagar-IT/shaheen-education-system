"use client";

import React from "react";
import Link from "next/link";
import { formatPKR, formatDate } from "@/lib/utils";
import { Emblem } from "@/components/public/emblem";
import { Printer, ArrowLeft, CheckCircle2, ReceiptText } from "lucide-react";

export type VoucherInvoice = {
  id: string;
  challanNo: string;
  receiptNo?: string | null;
  month: string;
  academicYear: string;
  tuition: number;
  lab: number;
  exam: number;
  other: number;
  discount: number;
  scholarshipTag?: string | null;
  lateFee: number;
  amount: number;
  paidAmount: number;
  dueDate: Date | string;
  status: string;
  paidAt?: Date | string | null;
  method?: string | null;
  student: {
    firstName: string;
    lastName: string;
    rollNumber: string;
    admissionNo: string;
    className: string;
    section: string;
    guardianName: string;
    branch: {
      code: string;
      name: string;
      address: string;
      phone: string;
    };
  };
};

const LINE_ITEMS = [
  { key: "tuition", label: "Monthly tuition fee" },
  { key: "lab", label: "Computer & science lab" },
  { key: "exam", label: "Examination & assessment" },
  { key: "other", label: "Stationery, library & misc." },
] as const;

export function VoucherTemplate({
  invoice,
  mode = "challan",
  bank,
  hideToolbar = false,
}: {
  invoice: VoucherInvoice;
  mode?: "challan" | "receipt";
  bank?: { bankName: string; account: string; title: string; oneLink: string };
  hideToolbar?: boolean;
}) {
  const gross = invoice.tuition + invoice.lab + invoice.exam + invoice.other;
  const net = Math.max(0, gross - invoice.discount);
  const payable = Math.max(0, net + invoice.lateFee);
  const balance = Math.max(0, payable - invoice.paidAmount);
  const bankDetails = bank ?? {
    bankName: "Askari Bank / Bank Alfalah",
    account: "0184-1005928491",
    title: "Shaheen Education System Muzaffarabad",
    oneLink: "100928",
  };

  const copies = mode === "receipt" ? ["Payment Receipt"] : ["Bank Copy", "School Copy", "Student Copy"];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {!hideToolbar && (
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/20 bg-slate-900/90 p-4 text-white shadow-xl backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Link
            href="/fees"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-cyan-400 transition hover:bg-white/10"
            aria-label="Back to fees"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-lg font-bold text-white">
                {mode === "receipt" ? "Official payment receipt" : "Official fee challan"}
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${
                  invoice.status === "PAID"
                    ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                    : "border border-amber-500/40 bg-amber-500/20 text-amber-300"
                }`}
              >
                {invoice.status === "PAID" && <CheckCircle2 className="h-3 w-3" />}
                {invoice.status}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-xs text-slate-400">
              {invoice.challanNo} • Due {formatDate(invoice.dueDate)} • {invoice.student.firstName}{" "}
              {invoice.student.lastName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/fees/${invoice.id}?mode=${mode === "receipt" ? "challan" : "receipt"}`}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-200 hover:bg-white/10"
          >
            <ReceiptText className="h-4 w-4" />
            {mode === "receipt" ? "View challan" : "View receipt"}
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110 active:scale-95"
          >
            <Printer className="h-4 w-4" /> Print
          </button>
        </div>
      </div>
      )}

      <div className="print-sheet rounded-2xl border border-slate-300 bg-white p-4 text-xs text-slate-900 shadow-xl">
        <div className={mode === "receipt" ? "" : "grid gap-4 md:grid-cols-3 print:grid-cols-3 print:gap-3"}>
          {copies.map((copyName, index) => (
            <div
              key={copyName}
              className={`relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-400 bg-white p-4 ${
                index > 0 ? "border-l-2 border-dashed" : ""
              }`}
            >
              <div className="pointer-events-none absolute bottom-10 right-0 opacity-5">
                <Emblem className="h-56 w-56" />
              </div>

              <div className="relative z-10">
                <div className="mb-2 flex items-center gap-2.5 border-b-2 border-slate-800 pb-2.5">
                  <Emblem className="h-10 w-10 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="font-serif text-[13px] font-black uppercase leading-tight tracking-tight text-slate-900">
                      Shaheen Education System
                    </h2>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-red-700">
                      Muzaffarabad • {invoice.student.branch.name}
                    </p>
                    <p className="truncate text-[9px] text-slate-600">{invoice.student.branch.address}</p>
                  </div>
                </div>

                <div className="mb-2 flex items-center justify-between rounded bg-slate-900 px-2 py-1 text-[10px] font-bold uppercase text-white">
                  <span className="font-mono tracking-wide text-amber-400">{copyName}</span>
                  <span className="font-mono text-cyan-300">CAMPUS: {invoice.student.branch.code}</span>
                </div>

                <div className="mb-2 rounded border border-slate-300 bg-slate-50 p-2 text-[9.5px] leading-tight">
                  <span className="font-bold text-slate-800">Bank:</span> {bankDetails.bankName}
                  <br />
                  <span className="font-bold text-slate-800">Title:</span> {bankDetails.title}
                  <br />
                  <span className="font-bold text-slate-800">A/C:</span> {bankDetails.account} (1Link 1Bill:{" "}
                  {bankDetails.oneLink})
                </div>

                <table className="mb-2.5 w-full text-[10px]">
                  <tbody>
                    {mode === "receipt" && invoice.receiptNo && (
                      <tr className="border-b border-slate-200">
                        <td className="py-0.5 font-medium text-slate-600">Receipt No:</td>
                        <td className="py-0.5 text-right font-mono font-black text-emerald-700">{invoice.receiptNo}</td>
                      </tr>
                    )}
                    <tr className="border-b border-slate-200">
                      <td className="py-0.5 font-medium text-slate-600">Challan No:</td>
                      <td className="py-0.5 text-right font-mono font-black text-slate-900">{invoice.challanNo}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-0.5 font-medium text-slate-600">Fee Month:</td>
                      <td className="py-0.5 text-right font-bold">
                        {invoice.month} ({invoice.academicYear})
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-0.5 font-medium text-slate-600">Admission No:</td>
                      <td className="py-0.5 text-right font-mono font-bold">{invoice.student.admissionNo}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-0.5 font-medium text-slate-600">Student:</td>
                      <td className="truncate py-0.5 text-right font-black text-slate-900">
                        {invoice.student.firstName} {invoice.student.lastName}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-0.5 font-medium text-slate-600">Guardian:</td>
                      <td className="truncate py-0.5 text-right font-medium">{invoice.student.guardianName}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-0.5 font-medium text-slate-600">Class / Section:</td>
                      <td className="py-0.5 text-right font-bold">
                        {invoice.student.className} - {invoice.student.section} (Roll: {invoice.student.rollNumber})
                      </td>
                    </tr>
                    <tr className="border-b-2 border-slate-800 bg-red-50/70">
                      <td className="py-0.5 font-bold text-red-700">Due Date:</td>
                      <td className="py-0.5 text-right font-black text-red-700">{formatDate(invoice.dueDate)}</td>
                    </tr>
                  </tbody>
                </table>

                <table className="w-full border border-slate-300 text-[10px]">
                  <thead className="border-b border-slate-300 bg-slate-100 font-bold text-slate-800">
                    <tr>
                      <th className="px-1.5 py-1 text-left">Particulars</th>
                      <th className="px-1.5 py-1 text-right">Amount (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    {LINE_ITEMS.map((item) =>
                      invoice[item.key] > 0 ? (
                        <tr key={item.key}>
                          <td className="px-1.5 py-1 font-sans text-slate-700">{item.label}</td>
                          <td className="px-1.5 py-1 text-right font-semibold">{invoice[item.key].toLocaleString()}</td>
                        </tr>
                      ) : null
                    )}
                    {invoice.discount > 0 && (
                      <tr className="text-emerald-800">
                        <td className="px-1.5 py-1 font-sans">
                          Concession{invoice.scholarshipTag ? ` — ${invoice.scholarshipTag}` : ""}
                        </td>
                        <td className="px-1.5 py-1 text-right font-semibold">
                          -{invoice.discount.toLocaleString()}
                        </td>
                      </tr>
                    )}
                    {invoice.lateFee > 0 && (
                      <tr className="text-red-700">
                        <td className="px-1.5 py-1 font-sans">Late payment surcharge</td>
                        <td className="px-1.5 py-1 text-right font-semibold">{invoice.lateFee.toLocaleString()}</td>
                      </tr>
                    )}
                    <tr className="border-t-2 border-slate-800 bg-slate-100 font-mono font-black text-slate-900">
                      <td className="px-1.5 py-1 font-sans font-bold">Total payable:</td>
                      <td className="px-1.5 py-1 text-right text-xs">{formatPKR(payable)}</td>
                    </tr>
                    {invoice.paidAmount > 0 && (
                      <>
                        <tr className="text-emerald-800">
                          <td className="px-1.5 py-1 font-sans">Amount received:</td>
                          <td className="px-1.5 py-1 text-right font-semibold">
                            {invoice.paidAmount.toLocaleString()}
                          </td>
                        </tr>
                        <tr className="bg-emerald-50 font-bold text-emerald-900">
                          <td className="px-1.5 py-1 font-sans">Balance:</td>
                          <td className="px-1.5 py-1 text-right">{formatPKR(balance)}</td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>

                {invoice.status !== "PAID" && mode === "challan" && (
                  <p className="mt-1.5 font-mono text-[9px] text-red-700">
                    A late surcharge applies after the due date and grace period.
                  </p>
                )}
                {mode === "receipt" && (
                  <p className="mt-1.5 font-mono text-[9px] text-emerald-700">
                    {invoice.paidAt ? `Received on ${formatDate(invoice.paidAt)}` : "Payment received"}
                    {invoice.method ? ` via ${invoice.method}` : ""}. This is a computer-generated receipt.
                  </p>
                )}
              </div>

              <div className="relative z-10 mt-3 border-t border-slate-300 pt-2 text-[9px] text-slate-600">
                <p className="font-semibold leading-tight text-slate-800">
                  * Fee once deposited is non-refundable. Please retain this document for your records.
                </p>
                <div className="mt-7 flex items-end justify-between border-t border-slate-400 pt-2">
                  <div className="text-center">
                    <div className="mb-0.5 w-20 border-b border-slate-400" />
                    <span>{mode === "receipt" ? "Received by" : "Cashier / Bank stamp"}</span>
                  </div>
                  <div className="text-center">
                    <div className="mb-0.5 w-20 border-b border-slate-400" />
                    <span>Authorised officer</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
