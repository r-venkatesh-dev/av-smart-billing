"use client";

import { useMemo, useState } from "react";
import { MonitorSmartphone, Search, X } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import { Pagination } from "@/components/ui/pagination";
import { formatDate } from "@/lib/format";

export interface DeviceItem {
  id: string;
  name: string;
  fingerprintPreview: string;
  status: string;
  activatedAt: string;
  lastValidatedAt: string;
  licenseId: string;
  maskedKey: string;
  customerName: string;
}

export function AdminDevicesTable({
  devices,
}: {
  devices: DeviceItem[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    let result = devices;
    if (statusFilter !== "ALL") {
      result = result.filter((d) => d.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.customerName.toLowerCase().includes(q) ||
          d.fingerprintPreview.toLowerCase().includes(q) ||
          d.maskedKey.toLowerCase().includes(q),
      );
    }
    return result;
  }, [devices, search, statusFilter]);

  const totalItems = filtered.length;
  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="surface overflow-hidden">
      {/* Search & Filter */}
      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by device name, customer, key…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="focus-ring h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-800 placeholder:text-slate-400 shadow-sm"
          />
          {search ? (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { label: "All", value: "ALL" },
            { label: "Active", value: "ACTIVE" },
            { label: "Deactivated", value: "DEACTIVATED" },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                statusFilter === tab.value
                  ? "bg-[#057c73] text-white shadow-sm"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Devices List */}
      <div className="divide-y divide-[#eef0f4]">
        {paginated.map((device) => (
          <div
            key={device.id}
            className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:px-6 hover:bg-[#fafaff] transition"
          >
            <span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-600">
              <MonitorSmartphone size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <strong className="text-sm text-[#344054]">{device.name}</strong>
              <p className="mt-0.5 truncate text-xs text-[#98a2b3]">
                {device.customerName} · {device.fingerprintPreview}
              </p>
            </div>
            <div className="text-xs text-[#667085]">
              <span className="block font-medium">Last seen</span>
              {formatDate(device.lastValidatedAt)}
            </div>
            <StatusBadge status={device.status} />
          </div>
        ))}
      </div>

      {!paginated.length ? (
        <div className="p-10 text-center text-sm text-[#667085]">
          {devices.length === 0
            ? "No device activations recorded yet."
            : "No devices match your search criteria."}
        </div>
      ) : null}

      <Pagination
        totalItems={totalItems}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setPage(1);
        }}
      />
    </div>
  );
}
