import { Client } from 'pg';

// The 31 sample books removed from production migrations by
// `0011_remove_sample_books.sql`, kept here for integration, security and
// end-to-end tests that verify library pagination, grade/subject filters,
// inactive replacement books, and cover imports. Standalone (no relative
// runtime imports) so both Vitest and Node's native TypeScript runner in e2e/
// can import it directly.

/** One sample book fixture matching the original catalog metadata. */
export interface SampleBookFixture {
  readonly id: string;
  readonly title: string;
  readonly intro: string;
  readonly gradeId: string;
  readonly subjectId: string;
  readonly status: 'active' | 'inactive';
  readonly replacementId: string | null;
  readonly createdAt: string;
}

/**
 * The 31 sample books, newest first, one minute apart. `bunny-counts` is
 * inactive and replaced by `carrot-counting`, which appears earlier in the
 * list so a sequential insert satisfies the `replacement_id` foreign key.
 */
export const SAMPLE_BOOKS: readonly SampleBookFixture[] = [
  {
    id: 'garden-rhymes',
    title: '花园里的小儿歌',
    intro:
      '跟着小兔老师在花园里念儿歌：小草发芽、蝴蝶跳舞、雨点敲门。每首儿歌都配着拍手的节奏，念着念着就记住了常用的字。',
    gradeId: 'preschool',
    subjectId: 'chinese',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 08:00:00+00',
  },
  {
    id: 'carrot-counting',
    title: '胡萝卜数数大冒险',
    intro:
      '小兔要把 20 根胡萝卜分给朋友们。一边帮它分，一边学会数到 100、比较多少，还能认识加号和减号。',
    gradeId: 'grade-1',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:59:00+00',
  },
  {
    id: 'hello-animals',
    title: 'Hello，动物朋友',
    intro: '认识 cat、dog、rabbit 等 30 个动物单词，跟着简单的句子说一说它们住在哪里、爱吃什么。',
    gradeId: 'grade-2',
    subjectId: 'english',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:58:00+00',
  },
  {
    id: 'moon-phases',
    title: '月亮为什么会变脸',
    intro:
      '有时圆圆的像盘子，有时弯弯的像小船。我们用一个手电筒和一个皮球，在家里就能做出月亮的样子变化，弄明白月相是怎么回事。最后还有一张月亮观察表，可以连续画一个月。',
    gradeId: 'grade-3',
    subjectId: 'science',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:57:00+00',
  },
  {
    id: 'robot-maze',
    title: '让小机器人走出迷宫',
    intro:
      '用拖动积木的方式给小机器人下指令：前进、转弯、重复。从一步一步走到学会用循环，一共 12 个关卡。',
    gradeId: 'grade-4',
    subjectId: 'coding',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:56:00+00',
  },
  {
    id: 'seasons-poems',
    title: '四季里的古诗',
    intro:
      '春天读《春晓》，夏天读《小池》，秋天读《山行》，冬天读《江雪》。每首诗都配了一幅画和一个小问题，帮你想一想诗人看到了什么、心里在想什么。',
    gradeId: 'grade-5',
    subjectId: 'chinese',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:55:00+00',
  },
  {
    id: 'shape-hide-and-seek',
    title: '形状捉迷藏',
    intro: '圆形藏在钟表里，三角形躲在屋顶上。跟着小兔在家里找一找，认识身边的形状。',
    gradeId: 'preschool',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:54:00+00',
  },
  {
    id: 'pizza-fractions',
    title: '分披萨学分数',
    intro:
      '一张披萨分给四个人，每人能吃几块？两张披萨分给三个人呢？从切披萨开始认识分数，再学会分数的比较、加减和约分。书里有 40 道生活里的小题，做完就能自己算清楚怎么分最公平。',
    gradeId: 'grade-6',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:53:00+00',
  },
  {
    id: 'my-school-day',
    title: 'My School Day 我的一天',
    intro: '跟着交换生 Amy 过完学校的一天，学会用英语介绍课程表、时间和喜欢的科目。',
    gradeId: 'grade-7',
    subjectId: 'english',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:52:00+00',
  },
  {
    id: 'pinyin-train',
    title: '拼音小火车',
    intro: '声母是车头，韵母是车厢，拼在一起就开动啦。',
    gradeId: 'grade-1',
    subjectId: 'chinese',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:51:00+00',
  },
  {
    id: 'seed-journey',
    title: '一颗种子的旅行',
    intro:
      '种子是怎么跑到远方的？有的乘着风，有的粘在小动物身上，有的被小鸟吃下又带走。观察身边的种子，再亲手种一盆豆芽。',
    gradeId: 'grade-2',
    subjectId: 'science',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:50:00+00',
  },
  {
    id: 'linear-functions',
    title: '一次函数的故事',
    intro: '从出租车计费、手机套餐讲起，看懂一次函数的图像，学会用它解决生活里的选择题。',
    gradeId: 'grade-8',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:49:00+00',
  },
  {
    id: 'abc-songs',
    title: 'ABC 唱唱书',
    intro: '26 个字母，每个都有一首短短的歌和一个好玩的动作。',
    gradeId: 'preschool',
    subjectId: 'english',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:48:00+00',
  },
  {
    id: 'times-table-garden',
    title: '乘法花园',
    intro: '九九乘法表种在花园里：每一行是一畦菜，每一格是一棵。数一数，背一背，再玩一玩乘法接龙。',
    gradeId: 'grade-3',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:47:00+00',
  },
  {
    id: 'bunny-counts',
    title: '小兔数萝卜',
    intro: '跟着小兔数一数菜园里的萝卜，学会 20 以内的数。',
    gradeId: 'grade-1',
    subjectId: 'math',
    status: 'inactive',
    replacementId: 'carrot-counting',
    createdAt: '2026-11-23 07:46:00+00',
  },
  {
    id: 'write-a-diary',
    title: '一起来写日记',
    intro: '今天发生了什么？从一件小事写起，学会把时间、地点、心情写清楚。',
    gradeId: 'grade-4',
    subjectId: 'chinese',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:45:00+00',
  },
  {
    id: 'electricity-at-home',
    title: '家里的电从哪里来',
    intro:
      '电是怎么从发电站跑进家里的插座的？认识电路、开关和导体，动手做一个会亮的小灯泡，还要记住用电的安全规则。',
    gradeId: 'grade-5',
    subjectId: 'science',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:44:00+00',
  },
  {
    id: 'argument-writing',
    title: '把道理说清楚：议论文入门',
    intro: '什么是论点、论据和论证？用身边的例子练习把一个想法说清楚、说服别人。',
    gradeId: 'grade-9',
    subjectId: 'chinese',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:43:00+00',
  },
  {
    id: 'arrow-cards',
    title: '箭头卡片编程',
    intro: '不用电脑也能学编程：用箭头卡片给小伙伴下指令，让他走到宝藏那里。',
    gradeId: 'grade-1',
    subjectId: 'coding',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:42:00+00',
  },
  {
    id: 'travel-english',
    title: '旅行英语小手册',
    intro: '问路、点餐、买票，用简单的英语在旅途中照顾好自己。',
    gradeId: 'grade-6',
    subjectId: 'english',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:41:00+00',
  },
  {
    id: 'reading-clocks',
    title: '认识钟表和时间',
    intro: '几点起床、几点上学？认识时针和分针，学会看整点、半点和几时几分。',
    gradeId: 'grade-2',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:40:00+00',
  },
  {
    id: 'tiny-cells',
    title: '细胞：看不见的小世界',
    intro:
      '用显微镜看洋葱表皮，你会发现一格一格的小房间，那就是细胞。认识细胞的结构，比较植物细胞和动物细胞的不同，再了解细胞怎样分裂、长大。每一章都有一个可以在家完成的小实验。',
    gradeId: 'grade-7',
    subjectId: 'science',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:39:00+00',
  },
  {
    id: 'mixing-colors',
    title: '颜色变变变',
    intro: '红色和黄色在一起会变成什么颜色？用水彩做实验，发现颜色的秘密。',
    gradeId: 'preschool',
    subjectId: 'science',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:38:00+00',
  },
  {
    id: 'my-family-tree',
    title: 'My Family 我的家人',
    intro: '用英语介绍爸爸妈妈、爷爷奶奶和兄弟姐妹，画一棵自己的家庭树。',
    gradeId: 'grade-3',
    subjectId: 'english',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:37:00+00',
  },
  {
    id: 'big-numbers',
    title: '大数有多大',
    intro: '一万粒米有多少？一亿秒有多长？用生活里的例子感受大数，学会读写和比较大数。',
    gradeId: 'grade-4',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:36:00+00',
  },
  {
    id: 'scratch-games',
    title: '用 Scratch 做小游戏',
    intro: '从一只会走路的小猫开始，加上按键控制、计分和关卡，做出属于自己的接水果游戏。',
    gradeId: 'grade-5',
    subjectId: 'coding',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:35:00+00',
  },
  {
    id: 'classical-chinese',
    title: '文言文不难读',
    intro: '从《论语》里的短句读起，认识常见的文言词，学会用联系上下文的方法猜词义。',
    gradeId: 'grade-8',
    subjectId: 'chinese',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:34:00+00',
  },
  {
    id: 'weather-station',
    title: '做一个小小气象站',
    intro: '用瓶子、吸管和纸杯做出雨量计、风向标和温度记录表，连续记录一周的天气。',
    gradeId: 'grade-6',
    subjectId: 'science',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:33:00+00',
  },
  {
    id: 'negative-numbers',
    title: '零下的温度：认识负数',
    intro: '冬天的温度为什么会是零下？从温度计和电梯楼层认识负数，学会在数轴上比较大小。',
    gradeId: 'grade-7',
    subjectId: 'math',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:32:00+00',
  },
  {
    id: 'reading-strategies',
    title: '英语阅读有方法',
    intro: '先看标题猜内容，再找关键词抓主旨。12 篇短文带你练会快速阅读。',
    gradeId: 'grade-9',
    subjectId: 'english',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:31:00+00',
  },
  {
    id: 'idiom-stories',
    title: '成语小故事',
    intro: '守株待兔、亡羊补牢、画蛇添足……每个成语都是一个小故事，读完还能讲给家人听。',
    gradeId: 'grade-2',
    subjectId: 'chinese',
    status: 'active',
    replacementId: null,
    createdAt: '2026-11-23 07:30:00+00',
  },
];

/** The ids of all 31 sample books. */
export const SAMPLE_BOOK_IDS: readonly string[] = SAMPLE_BOOKS.map((book) => book.id);

/**
 * Inserts the 31 sample books into a migrated test database, matching the
 * exact metadata, grade ranges, replacement link and timestamps they had
 * before `0011_remove_sample_books.sql`. Safe to call more than once.
 */
export async function seedSampleBooks(databaseUrl: string): Promise<void> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('begin');
    for (const book of SAMPLE_BOOKS) {
      await client.query(
        `insert into books
           (id, title, intro, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
            teaching_grade_id, teaching_grade_level, subject_id, status, replacement_id,
            created_at, updated_at)
         select $1, $2, $3, g.id, g.level, g.id, g.level, g.id, g.level, $5, $6, $7, $8, $8
         from grades g
         where g.id = $4
         on conflict (id) do nothing`,
        [
          book.id,
          book.title,
          book.intro,
          book.gradeId,
          book.subjectId,
          book.status,
          book.replacementId,
          book.createdAt,
        ],
      );
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}
