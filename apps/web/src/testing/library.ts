import type {
  BookCard,
  BookContentItem,
  BookContentsResponse,
  BookContentUnit,
  BookDetail,
  BookFiltersResponse,
  BookListResponse,
  Child,
  GradeRef,
  MeResponse,
  PracticePartResult,
  SubjectRef,
} from '@thinklet/contracts';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { ALE_ID, CHILDREN, DOUDOU_ID, XIAOMI_ID, childWithPassword } from './children';
import { worker } from './network';
import { errorBody, LINYUE, LINYUE_FAMILY_ID } from './sample-data';

// The library the design draws, served by a small fake of the api's book
// routes: the 13 grades, the 4 active subjects and 32 sample books, newest
// first, with solid-colour covers, the grade ranges, what 林悦的家 has done
// with them, and synthetic unit contents + per-child learning records for
// 英皇乐理五级精讲. The fake keeps what the tests change, so acquiring,
// choosing readers (with record cascade) and removing a book read back as
// the api would answer.

/** The grades in their set order: 学前 is `preschool`, the others `grade-<level>`. */
export const GRADES: readonly GradeRef[] = [
  '学前',
  '一年级',
  '二年级',
  '三年级',
  '四年级',
  '五年级',
  '六年级',
  '初一',
  '初二',
  '初三',
  '高一',
  '高二',
  '高三',
].map((name, level) => ({ id: level === 0 ? 'preschool' : `grade-${String(level)}`, name }));

/** The subjects in their set order. */
export const SUBJECTS: readonly SubjectRef[] = Object.entries({
  'logic-thinking': '逻辑思维',
  music: '音乐',
  science: '科学',
  coding: '编程',
}).map(([id, name]) => ({ id, name }));

/** The music theory book with synthetic units, progress and piano credit. */
export const ABRSM_BOOK_ID = 'abrsm-theory-grade-5';

/** The grades of a sample book: one grade's id, or the ids of the lowest and highest. */
type SampleGrades = string | readonly [string, string];

/** One sample book: id, title, grades, subject, cover colour (null without a cover) and intro. */
type SampleBook = readonly [string, string, SampleGrades, string, string | null, string];

const SAMPLE_BOOKS: readonly SampleBook[] = [
  [
    ABRSM_BOOK_ID,
    '英皇乐理五级精讲',
    ['grade-4', 'grade-8'],
    'music',
    '#6c1f33',
    '把英皇五级乐理考试的 24\u00a0个考点浓缩成 24\u00a0个单元：拍号和时值、谱号和调号、音阶和音程、和弦和终止式、术语和乐器，最后读一首完整的谱例。每个单元先看一道讲题，再做三道真题改编的练习。',
  ],
  [
    'moon-phases',
    '月亮为什么会变脸',
    'grade-3',
    'science',
    '#7f8fd6',
    '有时圆圆的像盘子，有时弯弯的像小船。我们用一个手电筒和一个皮球，在家里就能做出月亮的样子变化，弄明白月相是怎么回事。最后还有一张月亮观察表，可以连续画一个月。',
  ],
  [
    'garden-rhythm',
    '花园里的小节拍',
    ['preschool', 'grade-1'],
    'music',
    '#f6b27a',
    '跟着小兔老师在花园里拍手打节拍：一二拍、三拍子、快慢交替。在游戏里听出强拍和弱拍，感受音乐的节奏。',
  ],
  [
    'forest-clues',
    '森林推理大冒险',
    'grade-1',
    'logic-thinking',
    '#ffcf5c',
    '森林里谁拿走了小兔的篮子？顺着脚印、顺序和颜色线索一步步排除，学会找规律、做分类和简单推理。',
  ],
  [
    'instrument-friends',
    '听声音认乐器',
    'grade-2',
    'music',
    null,
    '清脆的木琴、低沉的大提琴、欢快的长笛……听一听 20 种乐器的声音，猜猜它们藏在乐队的哪个角落。',
  ],
  [
    'robot-maze',
    '让小机器人走出迷宫',
    ['grade-4', 'grade-8'],
    'coding',
    '#5cc2b4',
    '用拖动积木的方式给小机器人下指令：前进、转弯、重复。从一步一步走到学会用循环，一共 12 个关卡。',
  ],
  [
    'thinking-adventure-grade-6',
    '思维探险六级',
    ['grade-5', 'grade-7'],
    'logic-thinking',
    '#e98a9b',
    '围绕数论整除、短除模型、位值推理、算式巧算、字母化简、方程换元与分情况讨论等主题，用动态直观的图形推演和递进练习，帮孩子一步步建立清晰的逻辑思维能力。',
  ],
  [
    'pattern-hide-and-seek',
    '规律捉迷藏',
    'preschool',
    'logic-thinking',
    '#9ccf6e',
    '红黄蓝、红黄蓝，下一个颜色是什么？跟着小兔在家里找一找藏起来的排列规律，练出敏锐的观察力。',
  ],
  [
    'logic-scales',
    '天平上的小秘密',
    ['grade-4', 'grade-6'],
    'logic-thinking',
    '#f08a5d',
    '两个苹果和三个梨一样重，那六个梨能换几个苹果？从天平称重开始学会等量代换和逆向思考，书里有 40 道生活里的小谜题。',
  ],
  [
    'python-turtle',
    '用 Python 画几何图案',
    'grade-7',
    'coding',
    '#6fa8dc',
    '指挥屏幕上的小海龟前进、转弯、画圆，几行代码就能变出雪花、螺旋和万花筒，轻松跨进文本编程的大门。',
  ],
  [
    'melody-train',
    '音符小火车',
    'grade-1',
    'music',
    '#c39bd3',
    '哆来咪发唆拉西，七个音符排成队坐上小火车，边唱边听出声音的高低变化。',
  ],
  [
    'seed-journey',
    '一颗种子的旅行',
    'grade-2',
    'science',
    '#a3c585',
    '种子是怎么跑到远方的？有的乘着风，有的粘在小动物身上，有的被小鸟吃下又带走。观察身边的种子，再亲手种一盆豆芽。',
  ],
  [
    'strategy-games',
    '博弈与必胜策略',
    'grade-8',
    'logic-thinking',
    '#4f86c6',
    '轮流取石子、走棋盘、猜卡片，谁能稳赢？学会从终点倒推和寻找对称策略，看穿游戏背后的逻辑。',
  ],
  [
    'lullaby-box',
    '叮咚八音盒',
    'preschool',
    'music',
    '#ffb3c1',
    '12 首短短的童谣旋律，每首配一个拍手或摇铃动作，听着音乐认识快慢和轻重。',
  ],
  [
    'puzzle-garden',
    '迷宫与路径推理',
    'grade-3',
    'logic-thinking',
    '#8fd19e',
    '花园里的小路纵横交错，怎样一笔画完不走回头路？在画图和连线中发现路线与节点的奥秘。',
  ],
  [
    'bunny-sort',
    '小兔排排队',
    'grade-1',
    'logic-thinking',
    '#e0b973',
    '跟着小兔给菜园里的蔬菜按高矮、长短和顺序排排队，学会有条理地整理与比较。',
  ],
  [
    'sound-studio',
    '小小声音实验室',
    'grade-4',
    'music',
    '#f4a259',
    '声音是怎么发出来的？用橡皮筋、玻璃杯和吸管动手做小乐器，听懂音高、音量和音色的差别。',
  ],
  [
    'electricity-at-home',
    '家里的电从哪里来',
    'grade-5',
    'science',
    '#f9d56e',
    '电是怎么从发电站跑进家里的插座的？认识电路、开关和导体，动手做一个会亮的小灯泡，还要记住用电的安全规则。',
  ],
  [
    'deduction-cases',
    '侦探推理训练营',
    'grade-9',
    'logic-thinking',
    '#9b8ec7',
    '真话假话、充分必要、反证与归谬，用贴近生活的推理案件练会严密思考，拆穿藏在说法里的漏洞。',
  ],
  [
    'arrow-cards',
    '箭头卡片编程',
    'grade-1',
    'coding',
    null,
    '不用电脑也能学编程：用箭头卡片给小伙伴下指令，让他走到宝藏那里。',
  ],
  [
    'chord-colors',
    '和弦的色彩密码',
    'grade-6',
    'music',
    '#56b4d3',
    '为什么大三和弦听起来明亮，小三和弦带着一点温柔的忧伤？听辨常见和弦，试着给熟悉的旋律配伴奏。',
  ],
  [
    'time-detective',
    '日程表小侦探',
    'grade-2',
    'logic-thinking',
    '#f7a8a8',
    '先做哪件事、后做哪件事？通过安排周末计划和倒推时间线，学会有顺序地思考。',
  ],
  [
    'tiny-cells',
    '细胞：看不见的小世界',
    'grade-7',
    'science',
    '#7cc6a4',
    '用显微镜看洋葱表皮，你会发现一格一格的小房间，那就是细胞。认识细胞的结构，比较植物细胞和动物细胞的不同，再了解细胞怎样分裂、长大。每一章都有一个可以在家完成的小实验。',
  ],
  [
    'mixing-colors',
    '颜色变变变',
    'preschool',
    'science',
    '#ff9f80',
    '红色和黄色在一起会变成什么颜色？用水彩做实验，发现颜色的秘密。',
  ],
  [
    'rhythm-band',
    '厨房里的打击乐团',
    'grade-3',
    'music',
    '#b5a1e0',
    '锅碗瓢盆也能合奏？用身边的日用品编出四小节节奏型，和家人一起开一场客厅音乐会。',
  ],
  [
    'pixel-art-code',
    '像素画里的编码秘密',
    'grade-4',
    'coding',
    '#69b3e7',
    '电脑怎么用一串数字存下一幅画？自己动手给像素格子编码和解码，看懂图像压缩的原理。',
  ],
  [
    'scratch-games',
    '用 Scratch 做小游戏',
    'grade-5',
    'coding',
    '#ffb347',
    '从一只会走路的小猫开始，加上按键控制、计分和关卡，做出属于自己的接水果游戏。',
  ],
  [
    'web-playground',
    '动手做一张个人网页',
    'grade-8',
    'coding',
    '#c9a27e',
    '认识标签、样式和布局，从零写出一张能展示作品集的网页，在浏览器里立刻看到自己的设计。',
  ],
  [
    'weather-station',
    '做一个小小气象站',
    'grade-6',
    'science',
    '#87c4e6',
    '用瓶子、吸管和纸杯做出雨量计、风向标和温度记录表，连续记录一周的天气。',
  ],
  [
    'cipher-workshop',
    '密码破译工坊',
    'grade-7',
    'logic-thinking',
    '#a0b4d8',
    '移位密码、栅栏密码、频率分析……化身小小密码专家，一步步拆解加密规则，再设计自己的密信。',
  ],
  [
    'algorithm-trails',
    '算法里的寻路智慧',
    'grade-9',
    'coding',
    '#e7a977',
    '导航软件怎么瞬间找到最短路线？用图解和模拟演练理解广度搜索、贪心和动态规划的思路。',
  ],
  [
    'shadow-puzzles',
    '光影和镜像小实验',
    'grade-2',
    'science',
    '#d9a5c9',
    '为什么影子有时长、有时短？用小镜子和手电筒玩出对称图案，发现光沿直线传播和反射的规律。',
  ],
];

/** The book that has left the library; 林悦的家 still has it, and 小米 reads it. */
export const RETIRED_BOOK_ID = 'bunny-sort';

/** How many books a batch holds. */
export const BATCH_SIZE = 12;

/** The cover version of a cover that cannot be read. */
const MISSING_COVER = 'missing';

/** A valid 64-char hex content hash for synthetic test items. */
const ITEM_HASH = 'a'.repeat(64);

/** Compact synthetic units for 英皇乐理五级精讲 exercising every progress bar state. */
interface SyntheticUnit {
  readonly number: number;
  readonly title: string;
  readonly lecture: string;
  readonly practices: ReadonlyArray<{ readonly name: string; readonly parts: readonly string[] }>;
}

const ABRSM_UNITS: readonly SyntheticUnit[] = [
  {
    number: 1,
    title: '基础节拍',
    lecture: 'rhythm-intro',
    practices: [
      { name: 'rhythm-practice-1', parts: ['(a)', '(b)', '(c)'] },
      { name: 'rhythm-practice-2', parts: ['(a)', '(b)', '(c)'] },
      { name: 'rhythm-practice-3', parts: ['(a)', '(b)', '(c)'] },
    ],
  },
  {
    number: 2,
    title: '拍子改写',
    lecture: 'rewrite-intro',
    practices: [
      { name: 'rewrite-practice-1', parts: ['(a)'] },
      { name: 'rewrite-practice-2', parts: ['(a)'] },
      { name: 'rewrite-practice-3', parts: ['(a)'] },
    ],
  },
  {
    number: 3,
    title: '数拍子和时值',
    lecture: 'beats-intro',
    practices: [
      { name: 'beats-practice-1', parts: ['(a)', '(b)'] },
      { name: 'beats-practice-2', parts: ['(a)', '(b)'] },
      { name: 'beats-practice-3', parts: ['(a)', '(b)'] },
    ],
  },
  {
    number: 4,
    title: '谱号与音高',
    lecture: 'pitch-intro',
    practices: [
      { name: 'pitch-practice-1', parts: ['(a)'] },
      { name: 'pitch-practice-2', parts: ['(a)'] },
      { name: 'pitch-practice-3', parts: ['(a)'] },
    ],
  },
  {
    number: 5,
    title: '综合读谱',
    lecture: 'reading-intro',
    practices: [
      {
        name: 'reading-practice-1',
        parts: ['(a)', '(b)', '(c)', '(d)', '(e)', '(f)', '(g)', '(h)', '(i)', '(j)'],
      },
      {
        name: 'reading-practice-2',
        parts: ['(a)', '(b)', '(c)', '(d)', '(e)', '(f)', '(g)', '(h)', '(i)', '(j)'],
      },
      {
        name: 'reading-practice-3',
        parts: ['(a)', '(b)', '(c)', '(d)', '(e)', '(f)', '(g)', '(h)', '(i)', '(j)'],
      },
    ],
  },
];

/** Components declared for the synthetic music book contents (piano carries the credit line). */
const ABRSM_COMPONENTS: readonly string[] = ['piano', 'sound', 'abcjs'];

/** Per-child progress map: lecture watched (`true`) or practice part codes (`R`/`W`/`-`). */
export type ChildBookRecord = Readonly<Record<string, boolean | string>>;

const INITIAL_RECORDS: Readonly<Record<string, Readonly<Record<string, ChildBookRecord>>>> = {
  [ABRSM_BOOK_ID]: {
    [XIAOMI_ID]: {
      'rhythm-intro': true,
      'rhythm-practice-1': 'RRR',
      'rhythm-practice-2': 'RW-',
      'rewrite-intro': true,
      'rewrite-practice-1': 'R',
      'rewrite-practice-2': 'R',
      'rewrite-practice-3': 'R',
      'beats-intro': true,
      'beats-practice-1': 'RW',
      'beats-practice-2': 'W',
      'pitch-practice-1': 'R',
      'reading-practice-1': 'RRWR-RW---',
    },
    [DOUDOU_ID]: {
      'rhythm-intro': true,
      'rhythm-practice-1': 'RWR',
      'rewrite-intro': true,
      'rewrite-practice-1': 'W',
      'pitch-intro': true,
      'pitch-practice-1': 'R',
      'pitch-practice-2': 'R',
    },
  },
};

function partResultOf(code: string | undefined): PracticePartResult {
  if (code === 'R') {
    return 'right';
  }
  return code === 'W' ? 'wrong' : 'none';
}

function buildContentsUnits(record: ChildBookRecord | undefined): BookContentUnit[] {
  return ABRSM_UNITS.map((unit) => {
    const lectureWatched = record?.[unit.lecture] === true;
    const lecture: BookContentItem = {
      name: unit.lecture,
      kind: 'lecture',
      v: ITEM_HASH,
      watched: lectureWatched,
    };
    const practices: BookContentItem[] = unit.practices.map((practice) => {
      const value = record?.[practice.name];
      const text = typeof value === 'string' ? value : '';
      return {
        name: practice.name,
        kind: 'practice',
        v: ITEM_HASH,
        submitted: text.length > 0,
        parts: practice.parts.map((tag, index) => ({
          tag,
          result: partResultOf(text[index]),
        })),
      };
    });
    return {
      number: unit.number,
      title: unit.title,
      free: true,
      locked: false,
      items: [lecture, ...practices],
    };
  });
}

// Two more children who read 规律捉迷藏, so its card shows how the avatars
// overflow into a count as the design draws it. The pages do not list them
// among the family's children.
const XIAOYU = childWithPassword('c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e01', '小雨', 'xiaoyu');
const TIANTIAN = childWithPassword('c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e02', '天天', 'tiantian');

/** The books 林悦的家 has, with the children who read each, as the design draws them. */
const FAMILY_BOOKS: ReadonlyArray<readonly [string, readonly string[]]> = [
  [ABRSM_BOOK_ID, [XIAOMI_ID, DOUDOU_ID]],
  ['moon-phases', []],
  ['forest-clues', [XIAOMI_ID, DOUDOU_ID]],
  ['robot-maze', [ALE_ID]],
  ['thinking-adventure-grade-6', [XIAOMI_ID, ALE_ID]],
  ['pattern-hide-and-seek', [XIAOMI_ID, DOUDOU_ID, ALE_ID, XIAOYU.id, TIANTIAN.id]],
  ['seed-journey', [DOUDOU_ID]],
  [RETIRED_BOOK_ID, [XIAOMI_ID]],
  ['sound-studio', [XIAOMI_ID]],
  ['tiny-cells', []],
];

/**
 * 林悦 as the design draws her on the library: admin of 林悦的家 with one
 * request waiting, and of 爷爷奶奶家 with another, and a member of 外婆家.
 */
export const LINYUE_AS_DRAWN: MeResponse = {
  ...LINYUE,
  families: [
    { id: LINYUE_FAMILY_ID, name: '林悦的家', role: 'admin', pendingRequests: 1 },
    ...LINYUE.families.filter(({ id }) => id !== LINYUE_FAMILY_ID),
    {
      id: '3b5d7f9a-1c2e-4a4b-8d6f-8091a2b3c4d5',
      name: '爷爷奶奶家',
      role: 'admin',
      pendingRequests: 1,
    },
  ],
};

/** The address of 林悦的家's books in the api. */
export const BOOKS_PATH = `/api/families/${LINYUE_FAMILY_ID}/books`;

/** The address of one of 林悦的家's books in the api, with what follows it. */
export function bookPath(bookId: string, suffix = ''): string {
  return `${BOOKS_PATH}/${bookId}${suffix}`;
}

/** An error answer of the api. */
function refused(code: Parameters<typeof errorBody>[0], status: number): Response {
  return HttpResponse.json(errorBody(code), { status });
}

/** The grade with the id. */
function gradeRef(gradeId: string): GradeRef {
  const grade = GRADES.find(({ id }) => id === gradeId);
  if (!grade) {
    throw new Error(`No grade ${gradeId}`);
  }
  return grade;
}

/**
 * The ids asked for that name one of the options. The api leaves a grade
 * or subject that does not exist out of the filter rather than refusing it
 * (interfaces.md), so a filter of only such ids takes in every book.
 */
function knownIds(
  ids: readonly string[],
  options: ReadonlyArray<{ readonly id: string }>,
): string[] {
  return ids.filter((id) => options.some((option) => option.id === id));
}

/** The place in the set order of a grade that exists, which ranges are measured by. */
function gradeLevel(gradeId: string): number {
  return GRADES.indexOf(gradeRef(gradeId));
}

/** Whether any of the grades, all of them known, lies within the book's range, its ends included. */
function coversAnyGrade(book: BookCard, gradeIds: readonly string[]): boolean {
  const lowest = gradeLevel(book.minGrade.id);
  const highest = gradeLevel(book.maxGrade.id);
  return gradeIds.some((gradeId) => {
    const level = gradeLevel(gradeId);
    return level >= lowest && level <= highest;
  });
}

/** A sample book as the fake keeps it. */
interface KeptBook extends Omit<BookCard, 'coverUrl' | 'acquired' | 'readers'> {
  readonly color: string | null;
}

/** The library the api serves, which the tests change and look into. */
export class FakeLibrary {
  /** The books the family has, each with the ids of the children who read it. */
  readonly owned = new Map(FAMILY_BOOKS.map(([id, readers]) => [id, [...readers]]));
  /** Per-book, per-child study records; presence marks `hasRecords: true`. */
  readonly records = new Map<string, Map<string, ChildBookRecord>>(
    Object.entries(INITIAL_RECORDS).map(([bookId, byChild]) => [
      bookId,
      new Map(Object.entries(byChild).map(([childId, record]) => [childId, { ...record }])),
    ]),
  );
  /** The family's children in the order they were added; a test may take one away. */
  children: Child[];
  /**
   * Whether the covers cannot be read: their addresses carry a version of
   * their own, which no earlier test has loaded, and the api answers 404.
   */
  coversMissing = false;

  private readonly books: readonly KeptBook[] = SAMPLE_BOOKS.map(
    ([id, title, grades, subject, color, intro]) => {
      const [lowest, highest] = typeof grades === 'string' ? [grades, grades] : grades;
      return {
        id,
        title,
        intro,
        minGrade: gradeRef(lowest),
        maxGrade: gradeRef(highest),
        subject: SUBJECTS.find((known) => known.id === subject) ?? { id: subject, name: subject },
        status: id === RETIRED_BOOK_ID ? 'inactive' : 'active',
        color,
      };
    },
  );

  constructor(children: readonly Child[]) {
    this.children = [...children];
  }

  /** The book as the list shows it now. */
  card(bookId: string): BookCard {
    const { color, ...shown } = this.kept(bookId) ?? this.missing(bookId);
    const readers = this.owned.get(bookId) ?? [];
    const version = this.coversMissing ? MISSING_COVER : color?.slice(1);
    return {
      ...shown,
      coverUrl: color ? `/api/books/${bookId}/cover?v=${version ?? ''}` : null,
      acquired: this.owned.has(bookId),
      readers: this.readersKnown()
        .filter(({ id }) => readers.includes(id))
        .map(({ id, nickname }) => ({
          childId: id,
          nickname,
          hasRecords: this.records.get(bookId)?.has(id) ?? false,
        })),
    };
  }

  /**
   * The answer to a list request with these query parameters; the subjects
   * that do not exist are no part of the filter, as `knownIds` says.
   */
  list(search: URLSearchParams): Response {
    const found = this.scoped(search);
    if (!found) {
      return refused('child_not_found', 404);
    }
    const subjects = knownIds(search.getAll('subject'), SUBJECTS);
    const matching = found.filter(
      (book) => subjects.length === 0 || subjects.includes(book.subject.id),
    );
    const start = Number(search.get('cursor') ?? 0);
    const end = start + BATCH_SIZE;
    return HttpResponse.json({
      books: matching.slice(start, end),
      nextCursor: end < matching.length ? String(end) : null,
    } satisfies BookListResponse);
  }

  /** The answer to the filter options with these query parameters. */
  filters(search: URLSearchParams): Response {
    const found = this.scoped(search);
    if (!found) {
      return refused('child_not_found', 404);
    }
    const subjects = SUBJECTS.filter(({ id }) => found.some((book) => book.subject.id === id));
    return HttpResponse.json({ grades: [...GRADES], subjects } satisfies BookFiltersResponse);
  }

  /** The answer to a book's details. */
  detail(bookId: unknown): Response {
    const book = this.visibleBook(bookId);
    return book ? HttpResponse.json(this.detailOf(book.id)) : refused('book_not_found', 404);
  }

  /** The answer to a book's contents, with one reading child's progress when `childId` is given. */
  contents(bookId: unknown, childId: string | null): Response {
    const book = this.visibleBook(bookId);
    if (!book) {
      return refused('book_not_found', 404);
    }
    if (childId !== null && !this.isReader(book.id, childId)) {
      return refused('child_not_found', 404);
    }
    if (book.id !== ABRSM_BOOK_ID) {
      return HttpResponse.json({
        unlocked: true,
        units: [],
        components: [],
      } satisfies BookContentsResponse);
    }
    const record = childId ? this.records.get(book.id)?.get(childId) : undefined;
    return HttpResponse.json({
      unlocked: true,
      units: buildContentsUnits(record),
      components: [...ABRSM_COMPONENTS],
    } satisfies BookContentsResponse);
  }

  /** The answer to acquiring a book. */
  acquire(bookId: unknown): Response {
    const book = this.kept(bookId);
    if (!book) {
      return refused('book_not_found', 404);
    }
    if (!this.owned.has(book.id)) {
      if (book.status === 'inactive') {
        return refused('book_inactive', 409);
      }
      this.owned.set(book.id, []);
    }
    return HttpResponse.json(this.detailOf(book.id));
  }

  /** The answer to removing a book from the family's books. */
  remove(bookId: unknown): Response {
    const book = this.kept(bookId);
    if (!book) {
      return refused('book_not_found', 404);
    }
    if ((this.owned.get(book.id) ?? []).length > 0) {
      return refused('book_in_use', 409);
    }
    this.owned.delete(book.id);
    return new HttpResponse(null, { status: 204 });
  }

  /** The answer to setting the children who read a book; withdrawn children lose their records. */
  setReaders(bookId: unknown, childIds: readonly string[]): Response {
    const book = this.kept(bookId);
    const current = book && this.owned.get(book.id);
    if (!book || !current) {
      return book ? refused('book_not_acquired', 409) : refused('book_not_found', 404);
    }
    const family = this.readersKnown().map(({ id }) => id);
    if (childIds.some((id) => !family.includes(id))) {
      return refused('child_not_found', 404);
    }
    if (book.status === 'inactive' && childIds.some((id) => !current.includes(id))) {
      return refused('book_inactive', 409);
    }
    const next = family.filter((id) => childIds.includes(id));
    this.owned.set(book.id, next);
    const bookRecords = this.records.get(book.id);
    if (bookRecords) {
      for (const removed of current.filter((id) => !next.includes(id))) {
        bookRecords.delete(removed);
      }
    }
    return HttpResponse.json(this.detailOf(book.id));
  }

  /** A cover as the api serves it: a solid colour at 600×800. */
  cover(bookId: unknown, version: string | null): Response {
    const color = this.kept(bookId)?.color;
    if (!color || version === MISSING_COVER) {
      return refused('book_not_found', 404);
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="${color}"/></svg>`;
    return new HttpResponse(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
  }

  private visibleBook(bookId: unknown): KeptBook | undefined {
    const book = this.kept(bookId);
    return book && (book.status === 'active' || this.owned.has(book.id)) ? book : undefined;
  }

  private isReader(bookId: string, childId: string): boolean {
    const readers = this.owned.get(bookId) ?? [];
    return readers.includes(childId) && this.readersKnown().some(({ id }) => id === childId);
  }

  private kept(bookId: unknown): KeptBook | undefined {
    return this.books.find(({ id }) => id === bookId);
  }

  private missing(bookId: string): never {
    throw new Error(`No sample book ${bookId}`);
  }

  /** The family's children and the two who only read 规律捉迷藏, in the order they were added. */
  private readersKnown(): Child[] {
    return [...this.children, XIAOYU, TIANTIAN];
  }

  private detailOf(bookId: string): BookDetail {
    const replacement =
      bookId === RETIRED_BOOK_ID ? { id: 'forest-clues', title: '森林推理大冒险' } : null;
    return { ...this.card(bookId), replacement };
  }

  /**
   * The books of the query's scope and grades, or null for a child who is
   * not the family's. A book is of the grades asked for when any of them
   * lies within its range; the grades that do not exist are no part of the
   * filter, as `knownIds` says.
   */
  private scoped(search: URLSearchParams): BookCard[] | null {
    const scope = search.get('scope') ?? 'library';
    const child = search.get('child');
    if (scope === 'child' && !this.children.some(({ id }) => id === child)) {
      return null;
    }
    const grades = knownIds(search.getAll('grade'), GRADES);
    return this.books
      .map(({ id }) => this.card(id))
      .filter((book) => {
        if (scope === 'family') {
          return book.acquired;
        }
        return scope === 'child'
          ? book.readers.some(({ childId }) => childId === child)
          : book.status === 'active';
      })
      .filter((book) => grades.length === 0 || coversAnyGrade(book, grades));
  }
}

/** The api's book routes, answered by the fake. */
function libraryRoutes(fake: FakeLibrary): HttpHandler[] {
  const book = '/api/families/:familyId/books/:bookId';
  const search = (request: Request) => new URL(request.url).searchParams;
  return [
    http.get('/api/families/:familyId/children', () => HttpResponse.json(fake.children)),
    http.get('/api/families/:familyId/book-filters', ({ request }) =>
      fake.filters(search(request)),
    ),
    http.get('/api/families/:familyId/books', ({ request }) => fake.list(search(request))),
    http.get(`${book}/contents`, ({ params, request }) =>
      fake.contents(params['bookId'], search(request).get('child')),
    ),
    http.get(book, ({ params }) => fake.detail(params['bookId'])),
    http.put(`${book}/acquisition`, ({ params }) => fake.acquire(params['bookId'])),
    http.delete(`${book}/acquisition`, ({ params }) => fake.remove(params['bookId'])),
    http.put(`${book}/readers`, async ({ params, request }) => {
      const { childIds } = (await request.json()) as { childIds: string[] };
      return fake.setReaders(params['bookId'], childIds);
    }),
    http.get('/api/books/:bookId/cover', ({ params, request }) =>
      fake.cover(params['bookId'], search(request).get('v')),
    ),
  ];
}

/**
 * Serves the library of the design for every family: the children, the
 * filter options, the books in batches of 12, a book's details and contents,
 * acquiring and removing a book, setting its readers and the covers, with
 * the api's error codes. Returns the fake, which keeps what the tests change.
 */
export function stubLibrary(children: readonly Child[] = CHILDREN): FakeLibrary {
  const fake = new FakeLibrary(children);
  worker.use(...libraryRoutes(fake));
  return fake;
}
