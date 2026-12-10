import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  Pause,
  Square,
  Trash2,
  AlertTriangle,
  Users,
  Link2,
  X,
  Activity,
} from 'lucide-react';
import {
  AccountItem,
  EngineSettings,
  ExecutionLogEntry,
  MultiTaskJob,
  SoloTaskMode,
  TaskConfig,
  calculateJobSubtaskProgress,
  calculateMultiTaskProgress,
  computeAutoConcurrencyAllocation,
  extractUrlId,
  getAccountPoolCapacity,
  normalizeTaskModes,
  parseCommentLines,
} from '../engine/eastmoneyEngine';
import {
  TenantAccount,
  extractCleanArticleUrl,
  getTenantEffectiveStatus,
  predictTenantJobOutcome,
} from '../engine/tenantEngine';
import { MultiJobControlAction } from '../App';
import { PerformanceBucket } from '../engine/telemetryEngine';
import { RealtimePerfDashboard } from './RealtimePerfDashboard';
import {
  AccountPoolHealthReport,
  AccountRepairSummary,
  disableUnhealthyAccounts,
  repairProblemAccounts,
  runAccountPoolHealthReport,
} from '../engine/accountHealthEngine';
import { AccountHealthPanel } from './AccountHealthPanel';
import { EastMoneyLogo } from './EastMoneyLogo';

interface CustomerWorkspaceViewProps {
  tenant: TenantAccount;
  task: TaskConfig;
  setTask: React.Dispatch<React.SetStateAction<TaskConfig>>;
  settings: EngineSettings;
  setSettings: React.Dispatch<React.SetStateAction<EngineSettings>>;
  accounts: AccountItem[];
  setAccounts: React.Dispatch<React.SetStateAction<AccountItem[]>>;
  multiJobs: MultiTaskJob[];
  selectedModes: SoloTaskMode[];
  setSelectedModes: React.Dispatch<React.SetStateAction<SoloTaskMode[]>>;
  onLaunchMultiTask: (overrideModes?: SoloTaskMode[], autoStart?: boolean) => void;
  onControlMultiJob: (jobId: string, action: MultiJobControlAction) => void;
  logs: ExecutionLogEntry[];
  perfBuckets: PerformanceBucket[];
  shareAdminAccountPool?: boolean;
  onExitPreview: () => void;
}

type ModePresetKey = 'click_only' | 'click_like' | 'all_three' | 'comment_only';

export const CustomerWorkspaceView: React.FC<CustomerWorkspaceViewProps> = ({
  tenant,
  task,
  setTask,
  settings,
  accounts,
  setAccounts,
  multiJobs,
  selectedModes,
  setSelectedModes,
  onLaunchMultiTask,
  onControlMultiJob,
  logs,
  perfBuckets,
  shareAdminAccountPool = false,
  onExitPreview,
}) => {
  const [toast, setToast] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [showAccountsDrawer, setShowAccountsDrawer] = useState<boolean>(false);
  const [showLogsDrawer, setShowLogsDrawer] = useState<boolean>(false);
  const [quickAccountsText, setQuickAccountsText] = useState<string>('');
  const [commentsDraft, setCommentsDraft] = useState<string>(task.comments.join('\n'));
  const [commentAutoSynced, setCommentAutoSynced] = useState<boolean>(false);
  const [healthReport, setHealthReport] = useState<AccountPoolHealthReport | null>(null);
  const [lastRepairSummary, setLastRepairSummary] = useState<AccountRepairSummary | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState<boolean>(false);

  useEffect(() => {
    const joined = task.comments.join('\n');
    const draftNormalized = parseCommentLines(commentsDraft).join('\n');
    if (joined !== draftNormalized) {
      setCommentsDraft(joined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.comments]);

  const pushToast = (text: string, type: 'ok' | 'warn' = 'ok') => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 3000);
  };

  const tenantStatus = getTenantEffectiveStatus(tenant);
  const poolCap = getAccountPoolCapacity(accounts, settings.daily_comment_limit);
  const runningCount = multiJobs.filter((j) => j.status === 'running').length;
  const queuedCount = multiJobs.filter((j) => j.status === 'queued').length;
  const hasComposerUrl = Boolean(extractUrlId(task.url));
  const estimatedConcurrentPosts = Math.max(
    1,
    Math.min(
      tenant.maxActiveTasks,
      runningCount + queuedCount + (hasComposerUrl && queuedCount === 0 ? 1 : 0)
    )
  );
  const autoAlloc = computeAutoConcurrencyAllocation({
    proxyApiUrl: settings.proxy_api_url,
    proxyQpsLimit: settings.proxy_qps_limit ?? 6,
    readEngine: settings.read_engine || 'browser',
    activePostCount: estimatedConcurrentPosts,
    tenantMaxConcurrency: tenant.maxConcurrency,
    autoConcurrency: true,
    modes: selectedModes,
    targetClicks: task.target_clicks,
    hostCpuCores: settings.host_cpu_cores ?? 16,
    hostRamGb: settings.host_ram_gb ?? 32,
    hostBandwidthMbps: settings.host_bandwidth_mbps ?? 100,
  });

  const prediction = predictTenantJobOutcome({
    url: task.url,
    modes: selectedModes,
    targetClicks: task.target_clicks,
    targetLikes: task.target_likes,
    targetComments: task.target_comments,
    concurrency: autoAlloc.perPostConcurrency,
    hasProxyApi: true,
    platformManagedProxy: true,
    readyAccountsCount: poolCap.availableAccounts,
    availableLikeH: poolCap.availableLikeH,
    dailyCommentLimit: settings.daily_comment_limit,
    tenant,
    runningJobsCount: runningCount,
    autoConcurrency: true,
    proxyQpsLimit: autoAlloc.proxyQpsLimit,
    activePostCount: autoAlloc.activePostCount,
    globalThrottled: autoAlloc.globalThrottled,
  });

  const currentPresetKey: ModePresetKey =
    selectedModes.length === 1 && selectedModes[0] === 'click'
      ? 'click_only'
      : selectedModes.length === 1 && selectedModes[0] === 'comment'
      ? 'comment_only'
      : selectedModes.includes('click') &&
        selectedModes.includes('like') &&
        selectedModes.includes('comment')
      ? 'all_three'
      : 'click_like';

  const applyPreset = (key: ModePresetKey) => {
    const nextModes: SoloTaskMode[] =
      key === 'click_only'
        ? ['click']
        : key === 'click_like'
        ? ['click', 'like']
        : key === 'comment_only'
        ? ['comment']
        : ['click', 'like', 'comment'];
    setSelectedModes(normalizeTaskModes(nextModes));
  };

  const handleUrlInput = (rawVal: string) => {
    const cleaned = extractCleanArticleUrl(rawVal);
    const id = extractUrlId(cleaned);
    setTask((prev) => ({
      ...prev,
      url: cleaned,
      resolved_url_id: id || prev.resolved_url_id,
      resolved_postid: id ? '' : prev.resolved_postid,
    }));
  };

  const handleCommentsChange = (rawVal: string, fromPaste = false) => {
    setCommentsDraft(rawVal);
    const lines = parseCommentLines(rawVal);
    setTask((prev) => ({
      ...prev,
      comments: lines,
      target_comments: lines.length > 0 ? lines.length : prev.target_comments,
    }));
    if (lines.length > 0) {
      setCommentAutoSynced(true);
      if (fromPaste) {
        pushToast(`已识别 ${lines.length} 条评论，自动设为目标 ${lines.length} 条`);
      }
    } else {
      setCommentAutoSynced(false);
    }
  };

  const handleQueuePost = () => {
    if (!prediction.canQueue) {
      pushToast(prediction.headline, 'warn');
      return;
    }
    const idShort = (extractUrlId(task.url) || '').slice(-6);
    onLaunchMultiTask(selectedModes, false);
    setTask((prev) => ({ ...prev, url: '', resolved_url_id: '', resolved_postid: '' }));
    pushToast(`已加入待跑列表（…${idShort || '新文章'}），可继续粘贴下一篇`);
  };

  const handleRunNow = () => {
    if (!prediction.canStartNow) {
      pushToast(prediction.headline, 'warn');
      return;
    }
    onLaunchMultiTask(selectedModes, true);
    pushToast('任务已启动，可在下方实时查看进度');
  };

  const handleStartAll = () => {
    if (queuedCount === 0) return;
    const freeSlots = Math.max(0, tenant.maxActiveTasks - runningCount);
    if (freeSlots <= 0) {
      pushToast(`同时运行已达套餐上限（${tenant.maxActiveTasks} 篇）`, 'warn');
      return;
    }
    onControlMultiJob('', 'start_all_pending');
    pushToast(`已启动 ${Math.min(queuedCount, freeSlots)} 篇待跑文章`);
  };

  const handleImportQuickAccounts = () => {
    const lines = parseCommentLines(quickAccountsText);
    if (lines.length === 0) {
      pushToast('请先按每行 账号----密码 的格式粘贴', 'warn');
      return;
    }
    let added = 0;
    const newItems: AccountItem[] = [];
    for (const line of lines) {
      const parts = line.split(/----|,|\s+/).filter(Boolean);
      if (parts.length < 1) continue;
      const uname = parts[0].trim();
      const pwd = (parts[1] || '').trim();
      if (!uname || accounts.some((a) => a.username === uname)) continue;
      added++;
      newItems.push({
        id: `acc-cust-${Date.now()}-${added}`,
        username: uname,
        password: pwd,
        cookie: '',
        deviceid: '12dkmnjhbgtyhjko',
        like_deviceid: '35dkmnjhbgtyhjko',
        h: '',
        proxy_ip: '127.0.0.1',
        proxy_port: 1080,
        proxy_city: '平台专线',
        daily_comments_used: 0,
        total_clicks: 0,
        total_likes: 0,
        total_comments: 0,
        captcha_hits: 0,
        enabled: false,
        status: 'pending_harvest',
        harvest_status: 'pending_login',
        last_action_at: '待自动抓包',
      });
    }
    if (newItems.length > 0) {
      setAccounts((prev) => [...newItems, ...prev]);
    }
    setQuickAccountsText('');
    pushToast(`已导入 ${newItems.length} 个新账号（待自动抓包后启用）`);
  };

  const handleRunHealthCheck = () => {
    setIsCheckingHealth(true);
    window.setTimeout(() => {
      const report = runAccountPoolHealthReport(accounts, settings.daily_comment_limit);
      setHealthReport(report);
      setIsCheckingHealth(false);
      pushToast(
        `体检完成：健康 ${report.healthyCount} · 警告 ${report.warningCount} · 过期/缺凭证 ${
          report.expiredCount + report.missingCount
        }`,
        report.expiredCount + report.missingCount > 0 ? 'warn' : 'ok'
      );
    }, 100);
  };

  const handleDisableExpired = () => {
    if (!healthReport) return;
    const { updatedAccounts, disabledCount } = disableUnhealthyAccounts(accounts, healthReport);
    setAccounts(updatedAccounts);
    setHealthReport(runAccountPoolHealthReport(updatedAccounts, settings.daily_comment_limit));
    pushToast(
      disabledCount > 0 ? `已一键停用 ${disabledCount} 个失效账号` : '没有需要停用的失效账号'
    );
  };

  const handleOneClickRepair = () => {
    const result = repairProblemAccounts(accounts, healthReport || undefined, settings.daily_comment_limit);
    setAccounts(result.updatedAccounts);
    setHealthReport(result.afterReport);
    setLastRepairSummary(result.summary);
    const s = result.summary;
    pushToast(
      `一键修复完成：健康度 ${s.scoreBefore} → ${s.scoreAfter} 分（清冗余 ${s.cleanedCookieAccounts} · 补指纹 ${s.filledDeviceIdCount + s.filledLikeDeviceIdCount} · 去重h ${s.clearedDuplicateHCount}）`
    );
  };

  const needClick = selectedModes.includes('click');
  const needLike = selectedModes.includes('like');
  const needComment = selectedModes.includes('comment');
  const recognizedUrlId = extractUrlId(task.url);

  return (
    <div className="max-w-[1040px] mx-auto space-y-6 pb-8">
      {/* Floating Action Feedback Toast */}
      {toast && (
        <div
          id="cust-toast"
          role="status"
          className={`fixed top-16 right-6 z-50 px-4 py-2.5 rounded-xl border shadow-2xl backdrop-blur-md text-xs font-medium flex items-center gap-2 transition-all duration-150 ${
            toast.type === 'ok'
              ? 'bg-[#0B1E17]/95 border-emerald-500/35 text-emerald-200'
              : 'bg-[#21170A]/95 border-amber-500/35 text-amber-200'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Clean Brand Header with Fierce EastMoney Emblem */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1 pb-3 border-b border-orange-500/15">
        <div className="flex items-center gap-3.5">
          <EastMoneyLogo size={48} className="shrink-0" />
          <div className="space-y-1">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-white font-display">
                {tenant.displayName}
              </h1>
              <span className="text-[11px] font-mono font-semibold tracking-[0.16em] text-[#FF6A1A]">
                东财天枢 · PIVOT
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 tabular-nums">
              <span className="text-orange-100/90 font-medium">{tenant.planName}</span>
              <span aria-hidden="true" className="text-zinc-700">·</span>
              <span className={tenantStatus.canLogin ? 'text-emerald-400' : 'text-rose-400'}>
                {tenantStatus.label}
              </span>
              <span aria-hidden="true" className="text-zinc-700">·</span>
              <span>
                限额 {tenant.maxConcurrency} 线程 / {tenant.maxActiveTasks} 篇
              </span>
              <span aria-hidden="true" className="text-zinc-700">·</span>
              <span>
                在跑 <strong className="text-white font-mono">{runningCount}/{tenant.maxActiveTasks}</strong>
              </span>
              <span aria-hidden="true" className="text-zinc-700">·</span>
              <span>
                可用号 <strong className="text-white font-mono">{poolCap.availableAccounts}</strong>
                {shareAdminAccountPool && (
                  <span className="ml-1 text-emerald-400">(含平台共享)</span>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            id="cust-toggle-setup"
            onClick={() => setShowAccountsDrawer((v) => !v)}
            className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#181012] hover:bg-[#221518] text-orange-100/90 border border-orange-500/20 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#FF6A1A]" />
            我的账号池
            {showAccountsDrawer ? (
              <ChevronUp className="w-3.5 h-3.5 text-zinc-500" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
            )}
          </button>
          <button
            type="button"
            onClick={onExitPreview}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-orange-100 border border-transparent hover:border-orange-500/20 transition-colors whitespace-nowrap cursor-pointer"
          >
            返回管理员
          </button>
        </div>
      </header>

      {/* Collapsible Accounts-Only Drawer (No IP/Proxy Controls) */}
      {showAccountsDrawer && (
        <section className="bg-[#120D0F] border border-orange-500/[0.15] rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">我的东财账号池</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {shareAdminAccountPool
                  ? '管理员已开启账号池共享，点赞与评论可直接调用平台共享号池，也可继续导入自有号。'
                  : '仅点赞与评论需要账号；纯阅读模式无需导入，直接提交即可。'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAccountsDrawer(false)}
              aria-label="收起账号池"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {shareAdminAccountPool && (
            <div
              id="cust-shared-pool-banner"
              className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between gap-2"
            >
              <span>
                已自动接入管理员共享账号池（当前可用 <strong className="font-mono text-white">{poolCap.availableAccounts}</strong> 号 · 独立 h <strong className="font-mono text-white">{poolCap.availableLikeH}</strong> 个）
              </span>
              <span className="text-[11px] font-mono text-emerald-400 shrink-0">免导入直跑</span>
            </div>
          )}
          <textarea
            id="cust-acc-input"
            rows={3}
            value={quickAccountsText}
            onChange={(e) => setQuickAccountsText(e.target.value)}
            placeholder={'每行粘贴一个账号，格式：手机号----密码\n13800138001----Pass123456'}
            className="w-full px-3.5 py-2.5 bg-[#0A0708] border border-orange-500/15 focus:border-[#FF5A1A]/80 focus:outline-none rounded-xl text-xs text-zinc-100 placeholder:text-zinc-600 font-mono"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-400 font-mono tabular-nums">
              当前就绪 {poolCap.availableAccounts} 个账号（共 {accounts.length} 个）
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                id="cust-health-check-btn"
                disabled={isCheckingHealth}
                onClick={handleRunHealthCheck}
                className="px-3.5 py-2 rounded-xl text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" />
                {isCheckingHealth ? '检测中...' : '一键健康体检'}
              </button>
              <button
                type="button"
                onClick={handleImportQuickAccounts}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#FF6A1A] to-[#DC2626] hover:from-[#FF7D33] hover:to-[#EF4444] text-white transition-all whitespace-nowrap cursor-pointer"
              >
                导入到我的号池
              </button>
            </div>
          </div>

          {healthReport && (
            <AccountHealthPanel
              report={healthReport}
              isChecking={isCheckingHealth}
              onRecheck={handleRunHealthCheck}
              onDisableExpired={handleDisableExpired}
              onOneClickRepair={handleOneClickRepair}
              lastRepairSummary={lastRepairSummary}
              compact
            />
          )}
        </section>
      )}

      {/* Real-Time 10-Minute Performance Dashboard */}
      <RealtimePerfDashboard
        buckets={perfBuckets}
        isRunning={runningCount > 0}
        variant="tenant"
      />

      {/* Primary Composer — Volcanic Basalt Single Surface */}
      <section className="bg-[#120D0F] border border-orange-500/[0.15] rounded-2xl overflow-hidden shadow-[0_24px_64px_-24px_rgba(0,0,0,0.85)]">
        <div className="divide-y divide-orange-500/[0.09]">
          {/* Step 1: Link Command Bar */}
          <div className="p-5 sm:p-6 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="cust-url-input" className="text-xs font-medium text-orange-100/90">
                文章链接
              </label>
              {recognizedUrlId ? (
                <span className="text-xs font-mono text-[#FF7A18] tabular-nums">
                  已识别编号 · {recognizedUrlId.slice(-8)}
                </span>
              ) : (
                <span className="text-xs text-zinc-500">支持直接粘贴分享文案，自动提取链接</span>
              )}
            </div>
            <div className="relative flex items-center">
              <Link2 className="w-4 h-4 text-orange-400/60 absolute left-3.5 pointer-events-none" />
              <input
                id="cust-url-input"
                type="text"
                value={task.url}
                onChange={(e) => handleUrlInput(e.target.value)}
                placeholder="粘贴东方财富财富号文章链接..."
                className="w-full h-12 pl-10 pr-16 bg-[#0A0708] border border-orange-500/15 focus:border-[#FF5A1A]/85 focus:ring-2 focus:ring-[#FF5A1A]/20 focus:outline-none rounded-xl text-sm text-white placeholder:text-zinc-600 font-mono transition-all"
              />
              {task.url && (
                <button
                  type="button"
                  onClick={() => handleUrlInput('')}
                  className="absolute right-2.5 px-2.5 py-1 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  清空
                </button>
              )}
            </div>
          </div>

          {/* Step 2: Clean Segmented Mode Selection */}
          <div className="p-5 sm:p-6 space-y-3">
            <div className="text-xs font-medium text-orange-100/90">选择任务类型</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1 bg-[#0A0708] rounded-xl border border-orange-500/[0.12]">
              {[
                { key: 'click_only' as ModePresetKey, title: '只刷阅读', sub: '免耗账号' },
                { key: 'click_like' as ModePresetKey, title: '阅读 + 点赞', sub: '提升热度' },
                { key: 'all_three' as ModePresetKey, title: '全套组合', sub: '阅 + 赞 + 评' },
                { key: 'comment_only' as ModePresetKey, title: '仅发评论', sub: '评论区氛围' },
              ].map((item) => {
                const active = currentPresetKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => applyPreset(item.key)}
                    className={`px-3.5 py-2.5 rounded-lg text-left transition-all duration-150 cursor-pointer ${
                      active
                        ? 'bg-gradient-to-br from-[#2B120E] to-[#1E0C0C] text-white ring-1 ring-[#FF5A1A]/65 shadow-[0_6px_18px_-8px_rgba(255,90,26,0.55)]'
                        : 'text-zinc-400 hover:text-orange-100 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{item.title}</div>
                    <div className={`text-[11px] mt-0.5 ${active ? 'text-[#FF8A3D]' : 'text-zinc-500'}`}>
                      {item.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Parameters & Auto-Counting Comments */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {needClick && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 font-medium">目标阅读</span>
                    <input
                      type="number"
                      aria-label="自定义阅读目标"
                      min={1}
                      value={task.target_clicks}
                      onChange={(e) =>
                        setTask((p) => ({
                          ...p,
                          target_clicks: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-20 px-2.5 py-1 text-right bg-[#0A0708] border border-orange-500/15 focus:border-[#FF5A1A] focus:outline-none rounded-lg text-white font-mono tabular-nums text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[100, 500, 1000, 2000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setTask((p) => ({ ...p, target_clicks: v }))}
                        className={`py-2 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer ${
                          task.target_clicks === v
                            ? 'bg-gradient-to-r from-[#FF6A1A] to-[#DC2626] text-white'
                            : 'bg-[#0A0708] text-zinc-400 hover:text-orange-100 border border-white/[0.07]'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {needLike && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 font-medium">目标点赞</span>
                    <input
                      type="number"
                      aria-label="自定义点赞目标"
                      min={1}
                      value={task.target_likes}
                      onChange={(e) =>
                        setTask((p) => ({
                          ...p,
                          target_likes: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-20 px-2.5 py-1 text-right bg-[#0A0708] border border-orange-500/15 focus:border-[#FF5A1A] focus:outline-none rounded-lg text-white font-mono tabular-nums text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[10, 20, 50, 100].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setTask((p) => ({ ...p, target_likes: v }))}
                        className={`py-2 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer ${
                          task.target_likes === v
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#0A0708] text-zinc-400 hover:text-zinc-100 border border-white/[0.07]'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {needComment && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 font-medium">
                      目标评论
                      {commentAutoSynced && (
                        <span className="ml-2 text-[11px] text-emerald-400 font-normal">
                          已按粘贴条数自动同步
                        </span>
                      )}
                    </span>
                    <input
                      id="cust-target-comments-input"
                      type="number"
                      aria-label="自定义评论目标"
                      min={1}
                      value={task.target_comments}
                      onChange={(e) => {
                        setCommentAutoSynced(false);
                        setTask((p) => ({
                          ...p,
                          target_comments: Math.max(1, Number(e.target.value) || 1),
                        }));
                      }}
                      className="w-20 px-2.5 py-1 text-right bg-[#0A0708] border border-orange-500/15 focus:border-[#FF5A1A] focus:outline-none rounded-lg text-white font-mono tabular-nums text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[5, 10, 20, 30].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          setCommentAutoSynced(false);
                          setTask((p) => ({ ...p, target_comments: v }));
                        }}
                        className={`py-2 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer ${
                          task.target_comments === v
                            ? 'bg-amber-600 text-white'
                            : 'bg-[#0A0708] text-zinc-400 hover:text-zinc-100 border border-white/[0.07]'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Automatic Proxy-Pool + Post-Count Concurrency Allocation */}
              <div id="cust-auto-conc-card" className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium">智能并发分配</span>
                  <span
                    id="cust-auto-conc-value"
                    className="font-mono tabular-nums font-semibold text-[#FF7A18]"
                  >
                    已自动分配 {autoAlloc.perPostConcurrency} 线程/篇
                  </span>
                </div>
                <div className="px-3.5 py-2.5 rounded-lg bg-[#0A0708] border border-orange-500/[0.12] space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-zinc-200">
                    <span>{autoAlloc.formulaLabel}</span>
                    <span className="text-[11px] text-emerald-400 font-sans">免手动调节</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    {autoAlloc.reasonText}
                  </p>
                </div>
              </div>
            </div>

            {needComment && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="cust-comments-input" className="text-zinc-300 font-medium">
                    评论内容
                    <span className="ml-2 text-zinc-500 font-normal">
                      每行一条 · 粘贴后自动填充评论数量（当前 {task.comments.length} 条）
                    </span>
                  </label>
                  {commentsDraft && (
                    <button
                      type="button"
                      onClick={() => handleCommentsChange('', false)}
                      className="text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
                    >
                      清空
                    </button>
                  )}
                </div>
                <textarea
                  id="cust-comments-input"
                  rows={3}
                  value={commentsDraft}
                  onChange={(e) => handleCommentsChange(e.target.value, false)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text');
                    if (pasted !== undefined) {
                      setTimeout(() => {
                        const el = document.getElementById('cust-comments-input') as HTMLTextAreaElement | null;
                        if (el) handleCommentsChange(el.value, true);
                      }, 0);
                    }
                  }}
                  placeholder="粘贴或输入评论内容，每行一条，系统会自动识别条数..."
                  className="w-full px-3.5 py-2.5 bg-[#0A0708] border border-orange-500/15 focus:border-[#FF5A1A]/85 focus:outline-none rounded-xl text-xs text-zinc-100 placeholder:text-zinc-600 leading-relaxed"
                />
              </div>
            )}
          </div>

          {/* Step 4: Calm Action & Pre-Flight Prediction Footer */}
          <div
            id="cust-predict-banner"
            className="px-5 py-4 sm:px-6 bg-[#0E090B] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-0.5 min-w-0">
              <div
                className={`text-xs font-semibold ${
                  prediction.status === 'ready'
                    ? 'text-emerald-400'
                    : prediction.status === 'blocked'
                    ? 'text-rose-400'
                    : 'text-amber-300'
                }`}
              >
                {prediction.headline}
              </div>
              <div className="text-xs text-zinc-400 font-mono tabular-nums truncate">
                {prediction.detail}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                id="cust-queue-btn"
                onClick={handleQueuePost}
                disabled={!prediction.canQueue}
                className="px-4 py-2.5 rounded-xl text-xs font-medium bg-[#1A1113] hover:bg-[#26171A] disabled:opacity-35 disabled:cursor-not-allowed text-orange-100 border border-orange-500/20 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                加入待跑
              </button>
              <button
                type="button"
                id="cust-run-now-btn"
                onClick={handleRunNow}
                disabled={!prediction.canStartNow}
                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#FF6A1A] to-[#DC2626] hover:from-[#FF7D33] hover:to-[#EF4444] disabled:opacity-35 disabled:cursor-not-allowed text-white inline-flex items-center gap-1.5 transition-all shadow-[0_10px_28px_-8px_rgba(234,56,21,0.85)] whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                立即开始
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Task Queue Surface */}
      <section className="bg-[#120D0F] border border-orange-500/[0.14] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 sm:px-6 border-b border-orange-500/[0.09] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-sm font-semibold text-white">我的任务</h2>
            <span className="text-xs font-mono tabular-nums text-zinc-400">
              待跑 {queuedCount} · 运行中 {runningCount} · 共 {multiJobs.length} 篇
            </span>
          </div>
          <div className="flex items-center gap-2">
            {queuedCount > 0 && (
              <button
                type="button"
                id="cust-start-all-btn"
                onClick={handleStartAll}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3 h-3" />
                启动全部待跑 ({queuedCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onControlMultiJob('', 'clear_completed');
                pushToast('已清理已结束的任务');
              }}
              className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap cursor-pointer"
            >
              清理已完成
            </button>
            <button
              type="button"
              onClick={() => {
                onControlMultiJob('', 'stop_all');
                pushToast('已停止所有运行中的任务', 'warn');
              }}
              className="px-3 py-1.5 rounded-lg text-xs text-rose-300/90 hover:text-rose-200 hover:bg-rose-500/10 transition-colors whitespace-nowrap cursor-pointer"
            >
              全部停止
            </button>
          </div>
        </div>

        {multiJobs.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-500">
            在上方粘贴财富号文章链接，即可一键启动或批量加入待跑
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {multiJobs.map((job) => {
              const prog = calculateMultiTaskProgress(job);
              const sub = calculateJobSubtaskProgress(job);
              const readDiff = job.observed_read_current - job.observed_read_start;
              const statusMap: Record<MultiTaskJob['status'], { text: string; color: string }> = {
                queued: { text: '待启动', color: 'text-amber-300' },
                running: { text: '运行中', color: 'text-emerald-400' },
                paused: { text: '已暂停', color: 'text-amber-300' },
                completed: { text: '已完成', color: 'text-blue-400' },
                stopped: { text: '已停止', color: 'text-zinc-500' },
              };
              const stInfo = statusMap[job.status];

              return (
                <div
                  key={job.id}
                  className="px-5 py-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/[0.015] transition-colors"
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className={`text-xs font-semibold ${stInfo.color}`}>{stInfo.text}</span>
                      <span aria-hidden="true" className="text-zinc-700">·</span>
                      <span className="text-sm font-medium text-white truncate">{job.title}</span>
                      <span className="text-xs font-mono tabular-nums text-zinc-400">
                        总进度 {prog.percent}% · 公开阅读 +{readDiff}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-1.5">
                      {sub.items.map((it) => (
                        <div key={it.mode} className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
                          <span className="text-zinc-500 w-7 shrink-0">{it.label}</span>
                          <div className="flex-1 h-1.5 bg-white/[0.07] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                it.mode === 'click'
                                  ? 'bg-gradient-to-r from-[#FF6A1A] to-[#EA3815]'
                                  : it.mode === 'like'
                                  ? 'bg-emerald-500'
                                  : 'bg-amber-400'
                              }`}
                              style={{ width: `${it.percent}%` }}
                            />
                          </div>
                          <span className="text-zinc-300 w-16 text-right shrink-0">
                            {it.completed}/{it.target}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {job.status === 'queued' && (
                      <button
                        type="button"
                        onClick={() => {
                          onControlMultiJob(job.id, 'start_pending');
                          pushToast(`已启动 ${job.title}`);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-[#FF6A1A] to-[#DC2626] hover:from-[#FF7D33] hover:to-[#EF4444] text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        开始
                      </button>
                    )}
                    {job.status === 'running' && (
                      <button
                        type="button"
                        onClick={() => {
                          onControlMultiJob(job.id, 'pause');
                          pushToast(`已暂停 ${job.title}`);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pause className="w-3 h-3" />
                        暂停
                      </button>
                    )}
                    {job.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() => {
                          onControlMultiJob(job.id, 'resume');
                          pushToast(`已继续 ${job.title}`);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        继续
                      </button>
                    )}
                    {(job.status === 'running' || job.status === 'paused') && (
                      <button
                        type="button"
                        onClick={() => {
                          onControlMultiJob(job.id, 'stop');
                          pushToast(`已停止 ${job.title}`, 'warn');
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.05] hover:bg-rose-500/15 text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Square className="w-3 h-3" />
                        停止
                      </button>
                    )}
                    {job.status !== 'running' && (
                      <button
                        type="button"
                        onClick={() => {
                          onControlMultiJob(job.id, 'remove');
                          pushToast('已从列表移除');
                        }}
                        aria-label={`移除任务 ${job.title}`}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.06] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quiet Collapsible Activity Feed */}
      <div className="border-t border-white/[0.06] pt-3">
        <button
          type="button"
          onClick={() => setShowLogsDrawer((v) => !v)}
          className="w-full flex items-center justify-between text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer py-1"
        >
          <span>最近执行记录（{Math.min(10, logs.length)} 条）</span>
          {showLogsDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        {showLogsDrawer && (
          <div className="mt-2.5 max-h-48 overflow-y-auto divide-y divide-orange-500/[0.07] bg-[#120D0F] border border-orange-500/[0.12] rounded-xl font-mono text-[11px]">
            {logs.slice(0, 10).map((lg) => (
              <div key={lg.id} className="px-3.5 py-2 flex items-center justify-between gap-3">
                <span className="text-zinc-300 truncate">{lg.detail}</span>
                <span className="text-zinc-500 shrink-0 tabular-nums">{lg.timestamp}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
