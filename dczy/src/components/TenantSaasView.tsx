import React, { useState } from 'react';
import {
  Copy,
  Check,
  Download,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Eye,
  Share2,
} from 'lucide-react';
import {
  SAAS_PLAN_PRESETS,
  SaasPlanTier,
  SaasServerSettings,
  TenantAccount,
  addDaysIso,
  buildTenantDeliveryCard,
  evaluateClusterTenantCapacity,
  formatDateIso,
  getTenantEffectiveStatus,
} from '../engine/tenantEngine';

interface TenantSaasViewProps {
  tenants: TenantAccount[];
  setTenants: React.Dispatch<React.SetStateAction<TenantAccount[]>>;
  saasSettings: SaasServerSettings;
  setSaasSettings: React.Dispatch<React.SetStateAction<SaasServerSettings>>;
  adminReadyAccountsCount: number;
  adminLikeHCount: number;
  previewTenantId: string | null;
  onSelectPreviewTenant: (tenantId: string | null) => void;
  onExportFullZip: () => void;
  onExportPatchZip: () => void;
}

export const TenantSaasView: React.FC<TenantSaasViewProps> = ({
  tenants,
  setTenants,
  saasSettings,
  setSaasSettings,
  adminReadyAccountsCount,
  adminLikeHCount,
  previewTenantId,
  onSelectPreviewTenant,
  onExportFullZip,
  onExportPatchZip,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('Zmt' + Math.floor(100000 + Math.random() * 899999));
  const [displayName, setDisplayName] = useState('');
  const [planTier, setPlanTier] = useState<SaasPlanTier>('monthly_basic');
  const [maxConcurrency, setMaxConcurrency] = useState<number>(
    SAAS_PLAN_PRESETS.monthly_basic.maxConcurrency
  );
  const [maxActiveTasks, setMaxActiveTasks] = useState<number>(
    SAAS_PLAN_PRESETS.monthly_basic.maxActiveTasks
  );
  const [validDays, setValidDays] = useState<number>(30);
  const [formError, setFormError] = useState<string>('');
  const [serverOrigin, setServerOrigin] = useState<string>(
    `http://你的ECS公网IP:${saasSettings.port}`
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const capacity = evaluateClusterTenantCapacity(tenants);

  const handlePlanChange = (nextTier: SaasPlanTier) => {
    setPlanTier(nextTier);
    const preset = SAAS_PLAN_PRESETS[nextTier];
    setMaxConcurrency(preset.maxConcurrency);
    setMaxActiveTasks(preset.maxActiveTasks);
    setValidDays(preset.defaultDays);
  };

  const handleAddTenant = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanUser || cleanUser === 'admin') {
      setFormError('请输入有效的英文/数字账号名（且不能为 admin）');
      return;
    }
    if (!password.trim() || password.trim().length < 4) {
      setFormError('登录密码至少 4 位');
      return;
    }
    if (tenants.some((t) => t.username.toLowerCase() === cleanUser.toLowerCase())) {
      setFormError(`账号 ${cleanUser} 已存在`);
      return;
    }
    setFormError('');
    const preset = SAAS_PLAN_PRESETS[planTier];
    const today = formatDateIso(new Date());
    const created: TenantAccount = {
      id: `ten-${Date.now()}`,
      username: cleanUser,
      password: password.trim(),
      displayName: displayName.trim() || cleanUser,
      planTier,
      planName: preset.label,
      expiresAt: addDaysIso(today, Math.max(1, validDays)),
      enabled: true,
      maxConcurrency: Math.max(1, Math.min(60, maxConcurrency)),
      maxActiveTasks: Math.max(1, Math.min(50, maxActiveTasks)),
      activeJobs: 0,
      accountsCount: 0,
      notes: '自带账号与代理池 · 物理隔离',
    };
    setTenants((prev) => [created, ...prev]);
    setUsername('');
    setDisplayName('');
    setPassword('Zmt' + Math.floor(100000 + Math.random() * 899999));
  };

  const handleRenew30 = (id: string) => {
    const today = formatDateIso(new Date());
    setTenants((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const status = getTenantEffectiveStatus(t, today);
        const base = status.daysRemaining < 0 ? today : t.expiresAt;
        return {
          ...t,
          enabled: true,
          expiresAt: addDaysIso(base, 30),
        };
      })
    );
  };

  const handleToggleEnabled = (id: string) => {
    setTenants((prev) =>
      prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t))
    );
  };

  const handleDeleteTenant = (id: string) => {
    if (previewTenantId === id) {
      onSelectPreviewTenant(null);
    }
    setTenants((prev) => prev.filter((t) => t.id !== id));
  };

  const handleCopyCard = (tenant: TenantAccount) => {
    const text = buildTenantDeliveryCard(tenant, serverOrigin, saasSettings.shareAdminAccountPool);
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(tenant.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-5">
      {/* Header & Deployment Actions */}
      <div className="bg-zinc-900/60 border border-white/10 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
            <ShieldCheck className="w-4 h-4" />
            <span>方案 A · 云端多租户 SaaS 托管（0 源码落地 · 月卡到期自动锁停）</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            租户月卡管理与云端交付中心
          </h1>
          <p className="text-xs text-zinc-400">
            客户仅通过网页账号密码登录使用自己的代理与东财号，数据物理隔离在 tenants/ 目录；下载补丁覆盖 ECS 即可生效。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {previewTenantId && (
            <button
              type="button"
              onClick={() => onSelectPreviewTenant(null)}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 cursor-pointer"
            >
              退出租户视角预览
            </button>
          )}
          <button
            type="button"
            onClick={onExportPatchZip}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            无损补丁 (.zip · 保留客户数据)
          </button>
          <button
            type="button"
            onClick={onExportFullZip}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出多租户完整包 (.zip)
          </button>
        </div>
      </div>

      {/* Host Capacity & Server Access Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          className={`lg:col-span-7 rounded-2xl border p-4 space-y-2.5 ${
            capacity.oversold
              ? 'bg-rose-950/30 border-rose-500/40'
              : 'bg-zinc-900/60 border-white/10'
          }`}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white">ECS 多租户承载评估 (16核 32G / 100Mbps 基准)</span>
            <span
              className={`font-mono font-semibold ${
                capacity.oversold ? 'text-rose-300' : 'text-emerald-400'
              }`}
            >
              {capacity.capacityHint}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs font-mono">
            <div className="bg-zinc-950/70 border border-white/10 rounded-xl p-2.5">
              <div className="text-zinc-500">有效月卡</div>
              <div className="text-lg font-bold text-white mt-0.5">
                {capacity.activeTenants}/{capacity.totalTenants} 户
              </div>
            </div>
            <div className="bg-zinc-950/70 border border-white/10 rounded-xl p-2.5">
              <div className="text-zinc-500">已售峰值槽位</div>
              <div className="text-lg font-bold text-blue-400 mt-0.5">
                {capacity.soldMaxWorkers} 窗
              </div>
            </div>
            <div className="bg-zinc-950/70 border border-white/10 rounded-xl p-2.5">
              <div className="text-zinc-500">满载峰值预估</div>
              <div className="text-lg font-bold text-amber-300 mt-0.5">
                ~{capacity.peakCpuEstimatePercent}% CPU · {capacity.peakRamEstimateGb}G
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-zinc-900/60 border border-white/10 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white">服务端监听与交付地址</span>
            <label className="inline-flex items-center gap-1.5 text-emerald-400 cursor-pointer">
              <input
                type="checkbox"
                checked={saasSettings.listenHost === '0.0.0.0'}
                onChange={(e) =>
                  setSaasSettings((prev) => ({
                    ...prev,
                    listenHost: e.target.checked ? '0.0.0.0' : '127.0.0.1',
                  }))
                }
                className="accent-emerald-500"
              />
              公网绑定 (0.0.0.0)
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label htmlFor="saas-admin-pwd" className="block text-[11px] text-zinc-400 mb-1">
                管理员 (admin) 初始密码
              </label>
              <input
                id="saas-admin-pwd"
                type="text"
                value={saasSettings.adminPassword}
                onChange={(e) =>
                  setSaasSettings((prev) => ({ ...prev, adminPassword: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label htmlFor="saas-origin-input" className="block text-[11px] text-zinc-400 mb-1">
                客户访问网址 (用于生成交付卡)
              </label>
              <input
                id="saas-origin-input"
                type="text"
                value={serverOrigin}
                onChange={(e) => setServerOrigin(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white font-mono"
              />
            </div>
          </div>
          <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Share2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>账号池分享</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                    saasSettings.shareAdminAccountPool
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {saasSettings.shareAdminAccountPool ? '已开启' : '已关闭'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                {saasSettings.shareAdminAccountPool
                  ? `租户可共享管理员账号池（${adminReadyAccountsCount} 号 / h:${adminLikeHCount}），后端调度不暴露 Cookie`
                  : '关闭时各租户仅使用自身导入的独立账号池（物理隔离）'}
              </p>
            </div>
            <button
              id="saas-share-account-pool-toggle"
              type="button"
              role="switch"
              aria-checked={saasSettings.shareAdminAccountPool}
              aria-label="账号池分享开关"
              onClick={() =>
                setSaasSettings((prev) => ({
                  ...prev,
                  shareAdminAccountPool: !prev.shareAdminAccountPool,
                }))
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                saasSettings.shareAdminAccountPool
                  ? 'bg-emerald-500 border-emerald-400'
                  : 'bg-zinc-800 border-white/15'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  saasSettings.shareAdminAccountPool ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Add New Tenant Form */}
      <form
        onSubmit={handleAddTenant}
        className="bg-zinc-900/60 border border-white/10 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">开通新月卡客户</h2>
          {formError && <span className="text-xs text-rose-400 font-medium">{formError}</span>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 items-end text-xs">
          <div>
            <label htmlFor="tenant-user-input" className="block text-[11px] text-zinc-400 mb-1">
              登录账号
            </label>
            <input
              id="tenant-user-input"
              type="text"
              placeholder="如 zmt_wang"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="tenant-pwd-input" className="block text-[11px] text-zinc-400 mb-1">
              登录密码
            </label>
            <input
              id="tenant-pwd-input"
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="tenant-name-input" className="block text-[11px] text-zinc-400 mb-1">
              客户备注
            </label>
            <input
              id="tenant-name-input"
              type="text"
              placeholder="如 王总自媒体"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white"
            />
          </div>
          <div>
            <label htmlFor="tenant-plan-select" className="block text-[11px] text-zinc-400 mb-1">
              套餐档位
            </label>
            <select
              id="tenant-plan-select"
              value={planTier}
              onChange={(e) => handlePlanChange(e.target.value as SaasPlanTier)}
              className="w-full px-2 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white"
            >
              {Object.values(SAAS_PLAN_PRESETS).map((p) => (
                <option key={p.tier} value={p.tier}>
                  {p.label} ({p.priceLabel})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tenant-conc-input" className="block text-[11px] text-zinc-400 mb-1">
              单篇并发上限
            </label>
            <input
              id="tenant-conc-input"
              type="number"
              min={1}
              max={60}
              value={maxConcurrency}
              onChange={(e) => setMaxConcurrency(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="tenant-tasks-input" className="block text-[11px] text-zinc-400 mb-1">
              最大同时篇数 / 天数
            </label>
            <div className="flex gap-1.5">
              <input
                id="tenant-tasks-input"
                type="number"
                min={1}
                max={50}
                title="最多同时运行篇数"
                value={maxActiveTasks}
                onChange={(e) => setMaxActiveTasks(Math.max(1, Number(e.target.value) || 1))}
                className="w-1/2 px-2 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-white font-mono"
              />
              <input
                id="tenant-days-input"
                type="number"
                min={1}
                max={365}
                title="开通天数"
                value={validDays}
                onChange={(e) => setValidDays(Math.max(1, Number(e.target.value) || 30))}
                className="w-1/2 px-2 py-1.5 bg-zinc-950 border border-white/15 rounded-lg text-emerald-300 font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-1.5 px-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            开通租户
          </button>
        </div>
      </form>

      {/* Tenant List Table */}
      <div className="bg-zinc-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">已开通月卡租户列表 ({tenants.length})</h2>
          <span className="text-[11px] text-zinc-400 font-mono">
            到期或停用后，服务端立即拒绝登录并自动停止其在跑任务
          </span>
        </div>

        <div className="overflow-x-auto border border-white/10 rounded-xl bg-zinc-950/60">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-zinc-400 bg-zinc-950">
                <th className="py-2.5 px-3 font-medium">客户 / 登录账号</th>
                <th className="py-2.5 px-3 font-medium">套餐与配额限制</th>
                <th className="py-2.5 px-3 font-medium">到期日 / 状态</th>
                <th className="py-2.5 px-3 font-medium">隔离目录</th>
                <th className="py-2.5 px-3 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {tenants.map((t) => {
                const eff = getTenantEffectiveStatus(t);
                const isPreviewing = previewTenantId === t.id;
                return (
                  <tr key={t.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-white">{t.displayName}</div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        {t.username} · 密: {t.password}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <div className="text-blue-300 font-semibold">{t.planName}</div>
                      <div className="text-[11px] text-zinc-400">
                        并发≤{t.maxConcurrency} · 同时≤{t.maxActiveTasks}篇
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <div className="text-zinc-200">{t.expiresAt}</div>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          eff.code === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : eff.code === 'expiring_soon'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {eff.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-400">
                      <div>tenants/{t.username}/config.json</div>
                      {saasSettings.shareAdminAccountPool && (
                        <div className="text-[10px] text-emerald-400 mt-0.5">
                          已共享 admin 号池 ({adminReadyAccountsCount}号)
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRenew30(t.id)}
                          className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/30 cursor-pointer inline-flex items-center gap-1"
                          title="续费 30 天"
                        >
                          <RefreshCw className="w-3 h-3" />
                          +30天
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(t.id)}
                          className={`px-2 py-1 rounded border cursor-pointer inline-flex items-center gap-1 ${
                            t.enabled
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25'
                              : 'bg-blue-500/15 text-blue-300 border-blue-500/30 hover:bg-blue-500/25'
                          }`}
                        >
                          {t.enabled ? (
                            <>
                              <UserX className="w-3 h-3" />
                              停用
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3 h-3" />
                              启用
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyCard(t)}
                          className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10 cursor-pointer inline-flex items-center gap-1"
                        >
                          {copiedId === t.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              已复制
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              交付卡
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectPreviewTenant(isPreviewing ? null : t.id)}
                          className={`px-2 py-1 rounded border cursor-pointer inline-flex items-center gap-1 ${
                            isPreviewing
                              ? 'bg-blue-600 text-white border-blue-400'
                              : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-white/10'
                          }`}
                          title="模拟该客户登录控制台时的界面与限流"
                        >
                          <Eye className="w-3 h-3" />
                          {isPreviewing ? '预览中' : '视角'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTenant(t.id)}
                          aria-label={`删除租户 ${t.username}`}
                          className="p-1 rounded bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border border-rose-500/25 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3-Step ECS Deployment Note */}
      <div className="bg-zinc-900/50 border border-white/10 rounded-2xl p-4 text-xs text-zinc-400 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-zinc-950/70 rounded-xl p-3 border border-white/5">
          <div className="font-bold text-white mb-1">1. 覆盖升级 ECS 服务端</div>
          <p>点击上方「无损补丁 (.zip)」解压覆盖到阿里云目录（自动保留原 config.json 与客户数据）。</p>
        </div>
        <div className="bg-zinc-950/70 rounded-xl p-3 border border-white/5">
          <div className="font-bold text-white mb-1">2. 放行端口 / 启动服务</div>
          <p>ECS 安全组放行 8686 端口，运行「0_服务端公网后台启动(无界面).bat」即可公网访问。</p>
        </div>
        <div className="bg-zinc-950/70 rounded-xl p-3 border border-white/5">
          <div className="font-bold text-white mb-1">3. 发号收租 · 0 源码外泄</div>
          <p>管理员用 admin 登录管理租户与续费；客户仅见工作台与自身任务，到期自动停机锁死。</p>
        </div>
      </div>
    </div>
  );
};
