"use client";

import { useMemo, useState } from "react";
import { Apple, ArrowUpRight, Search, Smartphone, X } from "lucide-react";
import {
  EditVersionButton,
  DeleteVersionButton,
  ToggleActiveButton,
  type AppVersionItem,
} from "@/components/app-version-dialogs";
import { Pagination } from "@/components/ui/pagination";
import { formatDate } from "@/lib/format";

export function AdminAppVersionsTable({
  versions,
}: {
  versions: AppVersionItem[];
}) {
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    let result = versions;
    if (platformFilter !== "ALL") {
      result = result.filter((v) => v.platform === platformFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (v) =>
          v.latestVersion.toLowerCase().includes(q) ||
          String(v.latestBuildNumber).includes(q) ||
          (v.releaseNotes && v.releaseNotes.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [versions, search, platformFilter]);

  const totalItems = filtered.length;
  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="surface overflow-hidden">
      {/* Header and Controls */}
      <div className="border-b border-[#eaecf0] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#101828]">Release Registry</h2>
            <p className="mt-0.5 text-xs text-[#667085]">
              Every client queries <code className="font-mono text-slate-700">/api/mobile/version?platform=...</code> for updates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search version, notes…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="focus-ring h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 shadow-sm"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-1">
              {[
                { label: "All", value: "ALL" },
                { label: "Android", value: "android" },
                { label: "iOS", value: "ios" },
              ].map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setPlatformFilter(tab.value);
                    setPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    platformFilter === tab.value
                      ? "bg-[#057c73] text-white shadow-sm"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[950px] text-left text-sm">
          <thead className="bg-[#f8f9fc] text-[11px] font-bold uppercase tracking-wider text-[#667085]">
            <tr>
              <th className="px-6 py-3.5">Platform</th>
              <th className="px-6 py-3.5">Version & Build</th>
              <th className="px-6 py-3.5">Min Required</th>
              <th className="px-6 py-3.5">Release Notes</th>
              <th className="px-6 py-3.5">Update Link</th>
              <th className="px-6 py-3.5">Status</th>
              <th className="px-6 py-3.5">Updated</th>
              <th className="px-6 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eaecf0]">
            {paginated.map((item) => (
              <tr key={item.id} className="transition hover:bg-[#fafbff]">
                <td className="px-6 py-4">
                  <span className="inline-flex items-center gap-2 font-bold capitalize text-[#344054]">
                    {item.platform === "ios" ? (
                      <span className="grid size-7 place-items-center rounded-lg bg-slate-100 text-slate-800">
                        <Apple size={15} />
                      </span>
                    ) : (
                      <span className="grid size-7 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                        <Smartphone size={15} />
                      </span>
                    )}
                    {item.platform}
                  </span>
                </td>

                <td className="px-6 py-4">
                  <span className="block font-bold text-[#101828]">v{item.latestVersion}</span>
                  <span className="font-mono text-xs text-[#667085]">
                    Build #{item.latestBuildNumber}
                  </span>
                </td>

                <td className="px-6 py-4">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                    Build #{item.minRequiredBuild}
                  </span>
                  {item.minRequiredBuild >= item.latestBuildNumber ? (
                    <span className="mt-1 block text-[10px] font-bold uppercase text-amber-600">
                      Force update
                    </span>
                  ) : (
                    <span className="mt-1 block text-[10px] text-[#98a2b3]">
                      Optional update
                    </span>
                  )}
                </td>

                <td className="max-w-[280px] px-6 py-4 text-xs text-[#475467]">
                  <p className="line-clamp-2" title={item.releaseNotes}>
                    {item.releaseNotes || "—"}
                  </p>
                </td>

                <td className="px-6 py-4">
                  <a
                    href={item.updateUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-[200px] items-center gap-1 truncate text-xs font-semibold text-[#057c73] hover:underline"
                    title={item.updateUrl}
                  >
                    <span className="truncate">{item.updateUrl}</span>
                    <ArrowUpRight size={13} className="shrink-0" />
                  </a>
                </td>

                <td className="px-6 py-4">
                  <ToggleActiveButton item={item} />
                </td>

                <td className="px-6 py-4 text-xs text-[#667085]">
                  {formatDate(item.updatedAt || item.createdAt)}
                </td>

                <td className="px-6 py-4 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <EditVersionButton item={item} />
                    <DeleteVersionButton item={item} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!paginated.length ? (
        <div className="p-10 text-center text-sm text-[#667085]">
          {versions.length === 0
            ? "No app versions configured yet."
            : "No app versions match your search criteria."}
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
