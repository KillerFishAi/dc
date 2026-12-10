export type SaasPlanTier = 'trial' | 'monthly_basic' | 'monthly_pro' | 'monthly_vip' | 'custom';

export interface SaasPlanPreset {
  tier: SaasPlanTier;
  label: string;
  defaultDays: number;
  maxConcurrency: number;
  maxActiveTasks: number;
  priceLabel: string;
}

export const SAAS_PLAN_PRESETS: Record<SaasPlanTier, SaasPlanPreset> = {
  trial: {
    tier: 'trial',
    label: '体验卡',
    defaultDays: 3,
    maxConcurrency: 3,
    maxActiveTasks: 2,
    priceLabel: '¥0 / 3天',
  },
  monthly_basic: {
    tier: 'monthly_basic',
    label: '基础月卡',
    defaultDays: 30,
    maxConcurrency: 5,
    maxActiveTasks: 4,
    priceLabel: '¥299 / 月',
  },
  monthly_pro: {
    tier: 'monthly_pro',
    label: '专业月卡',
    defaultDays: 30,
    maxConcurrency: 8,
    maxActiveTasks: 8,
    priceLabel: '¥499 / 月',
  },
  monthly_vip: {
    tier: 'monthly_vip',
    label: '旗舰月卡',
    defaultDays: 30,
    maxConcurrency: 16,
    maxActiveTasks: 12,
    priceLabel: '¥899 / 月',
  },
  custom: {
    tier: 'custom',
    label: '定制套餐',
    defaultDays: 30,
    maxConcurrency: 6,
    maxActiveTasks: 6,
    priceLabel: '自定义',
  },
};

export interface TenantAccount {
  id: string;
  username: string;
  password: string;
  displayName: string;
  planTier: SaasPlanTier;
  planName: string;
  expiresAt: string; // YYYY-MM-DD
  enabled: boolean;
  maxConcurrency: number;
  maxActiveTasks: number;
  activeJobs: number;
  accountsCount: number;
  notes?: string;
}

export interface SaasServerSettings {
  listenHost: string;
  port: number;
  adminPassword: string;
  allowPublicSignup: false;
  shareAdminAccountPool: boolean;
}

export const DEFAULT_SAAS_SETTINGS: SaasServerSettings = {
  listenHost: '0.0.0.0',
  port: 8686,
  adminPassword: 'admin888',
  allowPublicSignup: false,
  shareAdminAccountPool: false,
};

export interface EffectiveTenantAccountPool<T extends { username: string; enabled?: boolean }> {
  effectiveAccounts: T[];
  ownCount: number;
  sharedCount: number;
  usingSharedPool: boolean;
}

export function resolveTenantEffectiveAccounts<T extends { username: string; enabled?: boolean }>(
  tenantAccounts: T[],
  adminAccounts: T[],
  shareAdminAccountPool: boolean
): EffectiveTenantAccountPool<T> {
  const ownList = Array.isArray(tenantAccounts) ? tenantAccounts : [];
  if (!shareAdminAccountPool) {
    return {
      effectiveAccounts: [...ownList],
      ownCount: ownList.length,
      sharedCount: 0,
      usingSharedPool: false,
    };
  }
  const seen = new Set(ownList.map((a) => String(a.username || '').trim().toLowerCase()).filter(Boolean));
  const merged: T[] = [...ownList];
  let sharedCount = 0;
  for (const acc of adminAccounts || []) {
    if (acc.enabled === false) continue;
    const key = String(acc.username || '').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(acc);
    sharedCount += 1;
  }
  return {
    effectiveAccounts: merged,
    ownCount: ownList.length,
    sharedCount,
    usingSharedPool: true,
  };
}

export function formatDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const parts = String(baseIso || '').split('-').map((x) => parseInt(x, 10));
  let base: Date;
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    base = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  } else {
    const now = new Date();
    base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  base.setUTCDate(base.getUTCDate() + Math.trunc(days));
  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, '0');
  const d = String(base.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTenantDaysRemaining(expiresAt: string, nowIso?: string): number {
  const todayStr = nowIso || formatDateIso(new Date());
  const parseUtc = (iso: string): number => {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const expMs = parseUtc(expiresAt);
  const nowMs = parseUtc(todayStr);
  if (!Number.isFinite(expMs) || !Number.isFinite(nowMs)) return -1;
  return Math.floor((expMs - nowMs) / 86400000);
}

export type TenantStatusCode = 'active' | 'expiring_soon' | 'expired' | 'disabled';

export interface TenantEffectiveStatus {
  code: TenantStatusCode;
  label: string;
  daysRemaining: number;
  canLogin: boolean;
}

export function getTenantEffectiveStatus(
  tenant: TenantAccount,
  nowIso?: string
): TenantEffectiveStatus {
  const daysRemaining = getTenantDaysRemaining(tenant.expiresAt, nowIso);
  if (!tenant.enabled) {
    return {
      code: 'disabled',
      label: '已停用',
      daysRemaining,
      canLogin: false,
    };
  }
  if (daysRemaining < 0) {
    return {
      code: 'expired',
      label: `已到期 (${Math.abs(daysRemaining)}天)`,
      daysRemaining,
      canLogin: false,
    };
  }
  if (daysRemaining <= 3) {
    return {
      code: 'expiring_soon',
      label: daysRemaining === 0 ? '今日到期' : `剩 ${daysRemaining} 天`,
      daysRemaining,
      canLogin: true,
    };
  }
  return {
    code: 'active',
    label: `正常 · 剩 ${daysRemaining} 天`,
    daysRemaining,
    canLogin: true,
  };
}

export function extendTenantDays(
  tenant: TenantAccount,
  addDays: number,
  nowIso?: string
): TenantAccount {
  const todayStr = nowIso || formatDateIso(new Date());
  const rem = getTenantDaysRemaining(tenant.expiresAt, todayStr);
  const base = rem < 0 ? todayStr : tenant.expiresAt;
  return {
    ...tenant,
    enabled: true,
    expiresAt: addDaysIso(base, addDays),
  };
}

export interface TenantLimitCheck {
  allowed: boolean;
  cappedConcurrency: number;
  reason?: string;
}

export function enforceTenantLimits(
  tenant: TenantAccount,
  requestedConcurrency: number,
  runningTasksCount: number,
  nowIso?: string
): TenantLimitCheck {
  const status = getTenantEffectiveStatus(tenant, nowIso);
  if (!status.canLogin) {
    return {
      allowed: false,
      cappedConcurrency: 0,
      reason: !tenant.enabled ? '账号已停用，无法启动任务' : '月卡已到期，请联系续费后使用',
    };
  }
  if (runningTasksCount >= Math.max(1, tenant.maxActiveTasks)) {
    return {
      allowed: false,
      cappedConcurrency: Math.min(Math.max(1, requestedConcurrency), tenant.maxConcurrency),
      reason: `已达套餐上限（最多同时运行 ${tenant.maxActiveTasks} 篇）`,
    };
  }
  const capped = Math.max(1, Math.min(Math.trunc(requestedConcurrency) || 1, tenant.maxConcurrency));
  return {
    allowed: true,
    cappedConcurrency: capped,
  };
}

export interface ClusterTenantCapacity {
  totalTenants: number;
  activeTenants: number;
  expiredOrDisabledTenants: number;
  soldMaxWorkers: number;
  safeHostWorkerBudget: number;
  oversold: boolean;
  peakCpuEstimatePercent: number;
  peakRamEstimateGb: number;
  capacityHint: string;
}

export function evaluateClusterTenantCapacity(
  tenants: TenantAccount[],
  nowIso?: string
): ClusterTenantCapacity {
  const safeHostWorkerBudget = 96; // 16 vCPU / 31 GiB ECS safe Playwright worker ceiling
  let activeTenants = 0;
  let expiredOrDisabledTenants = 0;
  let soldMaxWorkers = 0;

  for (const t of tenants) {
    const st = getTenantEffectiveStatus(t, nowIso);
    if (st.canLogin) {
      activeTenants += 1;
      soldMaxWorkers += Math.max(1, t.maxConcurrency) * Math.max(1, t.maxActiveTasks);
    } else {
      expiredOrDisabledTenants += 1;
    }
  }

  const peakCpuEstimatePercent =
    soldMaxWorkers === 0 ? 3 : Math.min(99, Math.max(5, Math.round(soldMaxWorkers * 0.65)));
  const peakRamEstimateGb =
    soldMaxWorkers === 0 ? 0.5 : Number((0.5 + soldMaxWorkers * 0.22).toFixed(1));
  const oversold = soldMaxWorkers > safeHostWorkerBudget;

  let capacityHint = `余量充足 (已售 ${soldMaxWorkers}/${safeHostWorkerBudget} 并发槽)`;
  if (activeTenants === 0) {
    capacityHint = '暂无启用租户 · 单机可稳定托管 5~8 户';
  } else if (oversold) {
    capacityHint = `峰值已超单机安全上限 (${soldMaxWorkers}/${safeHostWorkerBudget} 槽) · 建议扩容或错峰限流`;
  }

  return {
    totalTenants: tenants.length,
    activeTenants,
    expiredOrDisabledTenants,
    soldMaxWorkers,
    safeHostWorkerBudget,
    oversold,
    peakCpuEstimatePercent,
    peakRamEstimateGb,
    capacityHint,
  };
}

export function buildTenantDeliveryCard(
  tenant: TenantAccount,
  serverOrigin: string,
  shareAdminAccountPool: boolean = false
): string {
  const cleanUrl = (serverOrigin || 'http://你的服务器IP:8686').replace(/\/+$/, '');
  return [
    `【东财天枢 · 云端专属工作台】`,
    `登录地址：${cleanUrl}`,
    `客户账号：${tenant.username}`,
    `登录密码：${tenant.password}`,
    `当前套餐：${tenant.planName}（上限 ${tenant.maxConcurrency}并发 × ${tenant.maxActiveTasks}篇）`,
    `有效期至：${tenant.expiresAt}`,
    shareAdminAccountPool
      ? `账号与代理：已由平台共享提供，登录后粘贴文章链接即可直接运行。`
      : `使用说明：浏览器直接打开即用，无需下载源码或安装环境；到期联系续费。`,
  ].join('\n');
}

export function createInitialTenants(todayIso?: string): TenantAccount[] {
  const base = todayIso || formatDateIso(new Date());
  return [
    {
      id: 'ten-1',
      username: 'zmt_zhang',
      password: 'Zm882190',
      displayName: '财经老张自媒体',
      planTier: 'monthly_basic',
      planName: '基础月卡',
      expiresAt: addDaysIso(base, 25),
      enabled: true,
      maxConcurrency: 5,
      maxActiveTasks: 4,
      activeJobs: 2,
      accountsCount: 45,
      notes: '首月付费客户 · 自带天启代理',
    },
    {
      id: 'ten-2',
      username: 'studio_vip',
      password: 'Vip99412',
      displayName: '量化投研工作室',
      planTier: 'monthly_pro',
      planName: '专业月卡',
      expiresAt: addDaysIso(base, 28),
      enabled: true,
      maxConcurrency: 8,
      maxActiveTasks: 8,
      activeJobs: 4,
      accountsCount: 120,
      notes: '高频多篇客户',
    },
    {
      id: 'ten-3',
      username: 'trial_lin',
      password: 'Tr102938',
      displayName: '林先生试用',
      planTier: 'trial',
      planName: '体验卡',
      expiresAt: addDaysIso(base, 2),
      enabled: true,
      maxConcurrency: 3,
      maxActiveTasks: 2,
      activeJobs: 0,
      accountsCount: 12,
      notes: '3天意向试用，待转化月卡',
    },
    {
      id: 'ten-4',
      username: 'expired_chen',
      password: 'Ch667788',
      displayName: '陈先生 (已到期)',
      planTier: 'monthly_basic',
      planName: '基础月卡',
      expiresAt: addDaysIso(base, -3),
      enabled: true,
      maxConcurrency: 5,
      maxActiveTasks: 4,
      activeJobs: 0,
      accountsCount: 30,
      notes: '已自动锁停，续费+30天即恢复',
    },
  ];
}

export function extractCleanArticleUrl(rawInput: string): string {
  const s = String(rawInput || '').trim();
  if (!s) return '';
  const m = s.match(/https?:\/\/[^\s"'<>]*eastmoney\.com\/news\/\d+(?:\.html)?[^\s"'<>]*/i);
  if (m) return m[0];
  const digitsOnly = s.match(/(\d{15,30})/);
  if (digitsOnly && !s.includes('http')) {
    return `https://caifuhao.eastmoney.com/news/${digitsOnly[1]}`;
  }
  return s;
}

export interface JobPredictionInput {
  url: string;
  modes: ('click' | 'like' | 'comment')[];
  targetClicks: number;
  targetLikes: number;
  targetComments: number;
  concurrency: number;
  hasProxyApi: boolean;
  platformManagedProxy?: boolean;
  readyAccountsCount: number;
  availableLikeH: number;
  dailyCommentLimit: number;
  tenant: TenantAccount;
  runningJobsCount: number;
  autoConcurrency?: boolean;
  proxyQpsLimit?: number;
  activePostCount?: number;
  globalThrottled?: boolean;
  nowIso?: string;
}

export interface JobPredictionResult {
  status: 'ready' | 'warn' | 'blocked';
  headline: string;
  detail: string;
  estimatedMinutes: number;
  requiredAccounts: number;
  allocatedConcurrency: number;
  canStartNow: boolean;
  canQueue: boolean;
}

export function predictTenantJobOutcome(input: JobPredictionInput): JobPredictionResult {
  const cleanUrl = extractCleanArticleUrl(input.url);
  const urlMatch = cleanUrl.match(/\/news\/(\d+)/);
  const modes = input.modes.length > 0 ? input.modes : (['click'] as ('click' | 'like' | 'comment')[]);
  const needClick = modes.includes('click');
  const needLike = modes.includes('like');
  const needComment = modes.includes('comment');

  const limitCheck = enforceTenantLimits(
    input.tenant,
    input.concurrency,
    input.runningJobsCount,
    input.nowIso
  );

  const reqClicks = needClick ? Math.max(1, input.targetClicks) : 0;
  const reqLikes = needLike ? Math.max(1, input.targetLikes) : 0;
  const reqComments = needComment ? Math.max(1, input.targetComments) : 0;

  const needAccountsForComments =
    reqComments > 0 ? Math.ceil(reqComments / Math.max(1, input.dailyCommentLimit)) : 0;
  const requiredAccounts = Math.max(reqLikes, needAccountsForComments);

  const effConc = Math.max(1, Math.min(input.concurrency, input.tenant.maxConcurrency));
  const clickMins = reqClicks > 0 ? (reqClicks * 5) / (effConc * 60) : 0;
  const likeMins = reqLikes > 0 ? (reqLikes * 1.2) / 60 : 0;
  const commentMins = reqComments > 0 ? reqComments * 0.45 : 0;
  const estimatedMinutes = Math.max(1, Math.ceil(Math.max(clickMins, likeMins, commentMins)));

  const actionParts: string[] = [];
  if (reqClicks > 0) actionParts.push(`阅读 +${reqClicks}`);
  if (reqLikes > 0) actionParts.push(`点赞 +${reqLikes}`);
  if (reqComments > 0) actionParts.push(`评论 +${reqComments}`);
  const summaryText = actionParts.join(' · ') || '未选任务';

  const statusCheck = getTenantEffectiveStatus(input.tenant, input.nowIso);
  if (!statusCheck.canLogin) {
    return {
      status: 'blocked',
      headline: !input.tenant.enabled ? '账号已停用，暂停下单' : '月卡已到期，请联系续费后使用',
      detail: '续费或启用后即可恢复提交与运行任务',
      estimatedMinutes: 0,
      requiredAccounts,
      allocatedConcurrency: effConc,
      canStartNow: false,
      canQueue: false,
    };
  }

  if (!urlMatch) {
    return {
      status: 'warn',
      headline: '粘贴财富号文章链接即可开始',
      detail: `当前目标：${summaryText} · 智能分配 ${effConc}线程/篇 · 预计约 ${estimatedMinutes} 分钟`,
      estimatedMinutes,
      requiredAccounts,
      allocatedConcurrency: effConc,
      canStartNow: false,
      canQueue: false,
    };
  }

  if (needClick && !input.platformManagedProxy && !input.hasProxyApi) {
    return {
      status: 'warn',
      headline: '请先配置动态代理提取链接',
      detail: '刷阅读需要动态代理 IP，配置一次后后续自动复用',
      estimatedMinutes,
      requiredAccounts,
      allocatedConcurrency: effConc,
      canStartNow: false,
      canQueue: true,
    };
  }

  if (reqLikes > input.availableLikeH) {
    return {
      status: 'warn',
      headline: `可用点赞账号不足（需 ${reqLikes} 个，当前 ${input.availableLikeH} 个）`,
      detail: '建议调低点赞数或补充可用账号，避免执行到一半中断',
      estimatedMinutes,
      requiredAccounts,
      allocatedConcurrency: effConc,
      canStartNow: true,
      canQueue: true,
    };
  }

  if (requiredAccounts > 0 && input.readyAccountsCount < requiredAccounts) {
    return {
      status: 'warn',
      headline: `账号余量偏紧（预计需 ${requiredAccounts} 个，当前就绪 ${input.readyAccountsCount} 个）`,
      detail: '可先加入队列，或调低点赞/评论目标数',
      estimatedMinutes,
      requiredAccounts,
      allocatedConcurrency: effConc,
      canStartNow: true,
      canQueue: true,
    };
  }

  if (!limitCheck.allowed) {
    return {
      status: 'warn',
      headline: `当前已开跑 ${input.runningJobsCount}/${input.tenant.maxActiveTasks} 篇（已达同时上限）`,
      detail: `可先点「加入待跑队列」，等前面文章跑完再点开始`,
      estimatedMinutes,
      requiredAccounts,
      allocatedConcurrency: effConc,
      canStartNow: false,
      canQueue: true,
    };
  }

  const accDesc = requiredAccounts > 0 ? `需号约 ${requiredAccounts} 个 (池余 ${input.readyAccountsCount} ✅)` : '纯代理模式(不耗号 ✅)';
  const concDesc =
    input.autoConcurrency !== false
      ? `智能分配 ${effConc}线程/篇${input.globalThrottled ? '(全局防429排队)' : ''}`
      : `${effConc}线程/篇`;
  return {
    status: 'ready',
    headline: `✅ 预判就绪：将执行 ${summaryText}`,
    detail: `文章 ${urlMatch[1].slice(-8)} · ${concDesc} · ${accDesc} · 约 ${estimatedMinutes} 分钟完成`,
    estimatedMinutes,
    requiredAccounts,
    allocatedConcurrency: effConc,
    canStartNow: true,
    canQueue: true,
  };
}

