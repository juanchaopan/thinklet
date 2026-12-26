/** One of the three public legal documents served under `/legal/*`. */
export type LegalDocKind = 'terms' | 'privacy' | 'children-privacy';

/** A numbered section inside a legal document. */
export interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
}

/** Static content of one legal document. */
export interface LegalDoc {
  readonly kind: LegalDocKind;
  readonly tabLabel: string;
  readonly route: string;
  readonly title: string;
  readonly summary: string;
  readonly sections: readonly LegalSection[];
}

export { CONSENT_VERSION as LEGAL_VERSION } from '@thinklet/contracts';
export const LEGAL_EFFECTIVE_DATE = '2026 年 12 月 26 日';
export const LEGAL_OPERATOR =
  '上海市浦东新区微思星核电子商务工作室（个体工商户）（简称「好奇星球」）';

export const LEGAL_DOCS: Record<LegalDocKind, LegalDoc> = {
  terms: {
    kind: 'terms',
    tabLabel: '用户协议',
    route: '/legal/terms',
    title: '好奇星球用户协议',
    summary:
      '欢迎使用「好奇星球」（thinklet）交互式学习平台。注册、登录或使用本服务前，请仔细阅读本协议。',
    sections: [
      {
        heading: '1. 服务内容与适用主体',
        paragraphs: [
          '「好奇星球」是由上海市浦东新区微思星核电子商务工作室（个体工商户）运营的面向 3–18 岁孩子及家长的交互式学习平台，提供互动讲题、练习、学习进度追踪与书本管理功能。',
          '家长账号面向年满 18 周岁、具备完全民事行为能力的监护人开放注册；孩子账号仅由家长在家庭内创建与管理，孩子无法自行注册。',
        ],
      },
      {
        heading: '2. 账号管理与家庭使用规范',
        paragraphs: [
          '您应妥善保管家长登录凭据、家庭码及孩子账号信息。同一家庭内可添加家庭成员与孩子账号，并管理孩子记住的设备。',
          '平台提供的书本免费单元可供家庭免费试学；通过正规站外渠道获得的一次性书本解锁钥匙，一经领取即永久绑定到所选家庭，仅限您自己的家庭内部使用，不得用于商业租借、倒卖、拼团出租号位或向家庭以外人员大规模共享。',
        ],
      },
      {
        heading: '3. 知识产权与违规处理',
        paragraphs: [
          '好奇星球平台上的课程内容、题目、插画、音频、交互组件与软件代码均受著作权法等相关法律保护。未经书面许可，不得复制、抓取、反编译或用于商业用途。',
          '若发现恶意倒卖、出租儿童位、高频异常轮换等违反家庭自用原则的行为，平台有权发出站内使用警告，并在核实后撤销相关书本解锁授权或限制账号使用。',
        ],
      },
      {
        heading: '4. 账号注销与协议变更',
        paragraphs: [
          '您可随时在「个人设置」中删除自己的账号（若仍为家庭管理员，需先交接管理员或删除家庭）。账号删除后，您在身份服务与好奇星球上的账号及个人数据将不可恢复地清除。',
          '我们可能根据法律法规与业务调整更新本协议，并在页面注明最新版本号与生效日期。',
        ],
      },
    ],
  },
  privacy: {
    kind: 'privacy',
    tabLabel: '隐私政策',
    route: '/legal/privacy',
    title: '好奇星球隐私政策',
    summary:
      '我们严格遵守《中华人民共和国个人信息保护法》等法律法规，按「最小必要」原则收集和保护您与家人的信息。',
    sections: [
      {
        heading: '1. 我们收集的信息及用途',
        paragraphs: [
          '家长账号信息：通过身份服务（Logto）注册登录时，我们保存身份标识（issuer 与 sub）、显示名字、邮箱（如有）及协议同意版本与时间；您的登录密码由身份服务安全托管，本站不接触、不保存家长密码。',
          '家庭与学习数据：包括家庭名称、时区、书本获取与解锁授权、孩子的练习对错结果、已观看讲题与学习时长。我们不保存孩子在练习中填写的原始文本或音频，也不在日志中记录姓名、邮箱、家庭码或解锁码明文。',
        ],
      },
      {
        heading: '2. 信息安全与存储保护',
        paragraphs: [
          '全站采用 HTTPS 加密传输；登录会话采用无状态 HttpOnly / Secure / SameSite=Lax Cookie；孩子的昵称、登录账号与设备名称在数据库中以 AES-256-GCM 独立字段加密存储，孩子的密码使用 argon2id 加盐散列保存。',
          '短时限流计数与一次性扫码登录链接存储在缓存中并自动过期，来源 IP 经不可逆 HMAC-SHA256 散列后用于防暴力试探，不保存明文 IP。',
        ],
      },
      {
        heading: '3. 您的权利与数据删除',
        paragraphs: [
          '您可随时在「个人设置」「家庭管理」「孩子」页面查阅、修改或删除相关资料，撤销孩子的记住设备，或彻底删除孩子账号、整个家庭及您本人的家长账号。',
          '账号、家庭或孩子删除时，对应业务数据将立即真删且不可恢复；系统审计表仅保留不含任何姓名、邮箱或昵称的匿名编号记录以满足安全溯源要求。',
        ],
      },
    ],
  },
  'children-privacy': {
    kind: 'children-privacy',
    tabLabel: '儿童个人信息保护规则',
    route: '/legal/children-privacy',
    title: '好奇星球儿童个人信息保护规则',
    summary:
      '本规则依据《儿童个人信息网络保护规定》制定，专门说明我们如何保护未满 14 周岁儿童的个人信息。',
    sections: [
      {
        heading: '1. 监护人统一创建与明示同意',
        paragraphs: [
          '好奇星球不开放儿童自行注册。儿童账号必须由其父母或其他监护人在登录家长账号后于家庭内创建，并在添加儿童时显式勾选监护人同意声明。',
          '我们仅为提供个性化学习记录之必需，收集监护人填写的儿童昵称（无需使用真实姓名）和家庭内登录账号，绝不要求收集儿童的身份证号、手机号、学校、家庭住址或人脸照片。',
        ],
      },
      {
        heading: '2. 加密隔离与零第三方广告追踪',
        paragraphs: [
          '儿童的昵称、账号和记住设备名称全部采用高强度字段级加密存储，且儿童登录会话与家长会话严格隔离，儿童端无法访问任何家长管理接口或付费/解锁信息。',
          '好奇星球页面不嵌入任何第三方广告 SDK、第三方统计跟踪脚本或站外社交分享插件，所有字体、音频与课程素材均由本站直接提供。',
        ],
      },
      {
        heading: '3. 监护人的查阅、更正与一键删除权',
        paragraphs: [
          '监护人可随时在家庭的「孩子」页面修改儿童昵称与账号、重设儿童密码、撤销任意已记住设备、撤回书本及学习记录，或一键删除整个儿童账号。',
          '删除儿童账号后，其加密资料、记住设备、已分派书本及全部学习记录将立即永久删除，无法恢复。',
        ],
      },
    ],
  },
};

export const LEGAL_TABS: readonly LegalDoc[] = [
  LEGAL_DOCS.terms,
  LEGAL_DOCS.privacy,
  LEGAL_DOCS['children-privacy'],
];
