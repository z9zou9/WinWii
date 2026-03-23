import { AppLayout } from "@/components/layout/AppLayout";
import {
  useAdminListUsers,
  useAdminUpdateUserStatus,
  type AdminListUsersStatus,
  type UpdateUserStatusRequestStatus,
} from "@workspace/api-client-react";
import { useState } from "react";
import { format } from "date-fns";
import { ShieldCheck, ShieldAlert, ShieldX, Search, Download, Trophy, Star, Zap, Flame } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

type UserLevel = { label: string; color: string; bg: string; icon: React.ReactNode };

function getUserLevel(totalEarned: number): UserLevel {
  if (totalEarned >= 200) return { label: "Legend", color: "#f59e0b", bg: "rgba(245,158,11,0.15)", icon: <Flame className="w-3 h-3" /> };
  if (totalEarned >= 50)  return { label: "Elite",  color: "#a855f7", bg: "rgba(168,85,247,0.15)", icon: <Trophy className="w-3 h-3" /> };
  if (totalEarned >= 5)   return { label: "Pro",    color: "#3b82f6", bg: "rgba(59,130,246,0.15)",  icon: <Star className="w-3 h-3" /> };
  return                           { label: "Beginner", color: "#6b7280", bg: "rgba(107,114,128,0.15)", icon: <Zap className="w-3 h-3" /> };
}

export default function AdminUsers() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const { data, isLoading } = useAdminListUsers({
    limit: 50,
    search: search || undefined,
    status: (statusFilter || undefined) as AdminListUsersStatus | undefined,
  });
  const updateStatus = useAdminUpdateUserStatus();

  const handleStatusChange = async (userId: string, status: string) => {
    if (!confirm(`Set user status to "${status}"?`)) return;
    await updateStatus.mutateAsync({ userId, data: { status: status as UpdateUserStatusRequestStatus } });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
  };

  const getRiskColor = (score: number) => {
    if (score >= 70) return "text-destructive";
    if (score >= 40) return "text-yellow-500";
    return "text-primary";
  };

  const handleExportCSV = () => {
    if (!data?.items.length) return;
    const headers = ["Name", "Email", "Balance", "Total Earned", "Total Withdrawn", "Level", "Status", "Risk Score", "Joined"];
    const rows = data.items.map(u => {
      const level = getUserLevel((u as any).totalEarned ?? 0);
      return [
        `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim(),
        u.email,
        `$${u.balance.toFixed(2)}`,
        `$${((u as any).totalEarned ?? 0).toFixed(2)}`,
        `$${((u as any).totalWithdrawn ?? 0).toFixed(2)}`,
        level.label,
        u.status,
        u.riskScore,
        format(new Date(u.createdAt), "yyyy-MM-dd"),
      ].join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `winwi-users-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppLayout requireAdmin>
      <div className="space-y-8 pb-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-4xl font-display font-bold mb-2">User Management</h1>
            <p className="text-muted-foreground">Review and manage user accounts on the platform.</p>
          </div>
          <button
            onClick={handleExportCSV}
            disabled={!data?.items.length}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed border border-primary/20 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by email or name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-background border border-border rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-primary"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="warned">Warned</option>
            <option value="banned">Banned</option>
          </select>
        </div>

        <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-secondary/50 border-b border-border">
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Level</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Balance</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Total Earned</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Risk</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Joined</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Loading...</td></tr>
                ) : data?.items.length === 0 ? (
                  <tr><td colSpan={8} className="p-12 text-center text-muted-foreground">No users found.</td></tr>
                ) : data?.items.map(user => {
                  const totalEarned = (user as any).totalEarned ?? 0;
                  const level = getUserLevel(totalEarned);
                  return (
                    <tr key={user.id} className="hover:bg-secondary/30 transition-colors">
                      <td className="px-6 py-4">
                        <p className="font-bold text-foreground">{user.firstName} {user.lastName}</p>
                        <p className="text-xs text-muted-foreground">{user.email}</p>
                        {user.isAdmin && <span className="text-xs text-accent font-medium">Admin</span>}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold"
                          style={{ background: level.bg, color: level.color }}
                        >
                          {level.icon}
                          {level.label}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-bold text-primary">${user.balance.toFixed(2)}</td>
                      <td className="px-6 py-4 text-sm font-semibold text-foreground">${totalEarned.toFixed(2)}</td>
                      <td className="px-6 py-4">
                        <span className={`font-bold ${getRiskColor(user.riskScore)}`}>{user.riskScore}</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                          user.status === 'active' ? 'bg-primary/10 text-primary' :
                          user.status === 'warned' ? 'bg-yellow-500/10 text-yellow-500' :
                          'bg-destructive/10 text-destructive'
                        }`}>
                          {user.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-muted-foreground">
                        {format(new Date(user.createdAt), "MMM d, yyyy")}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {user.status !== 'warned' && (
                            <button
                              title="Warn user"
                              onClick={() => handleStatusChange(user.id, 'warned')}
                              className="p-2 text-yellow-500 hover:bg-yellow-500/10 rounded-lg transition-colors"
                            >
                              <ShieldAlert className="w-4 h-4" />
                            </button>
                          )}
                          {user.status !== 'banned' && (
                            <button
                              title="Ban user"
                              onClick={() => handleStatusChange(user.id, 'banned')}
                              className="p-2 text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                            >
                              <ShieldX className="w-4 h-4" />
                            </button>
                          )}
                          {user.status !== 'active' && (
                            <button
                              title="Restore user"
                              onClick={() => handleStatusChange(user.id, 'active')}
                              className="p-2 text-primary hover:bg-primary/10 rounded-lg transition-colors"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data && (
            <div className="px-6 py-4 border-t border-border text-sm text-muted-foreground flex items-center justify-between">
              <span>Showing {data.items.length} of {data.total} users</span>
              <div className="flex items-center gap-4 text-xs">
                {[
                  { label: "Beginner", color: "#6b7280" },
                  { label: "Pro", color: "#3b82f6" },
                  { label: "Elite", color: "#a855f7" },
                  { label: "Legend", color: "#f59e0b" },
                ].map(l => (
                  <span key={l.label} className="flex items-center gap-1" style={{ color: l.color }}>
                    ● {l.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
