// The score library's demo page (demo.html lists the scripts it runs on).
// The page reaches the library's global ABCJS the way a component that
// draws music does, typed only as far as the page uses it.
{
  interface ScoreLibrary {
    renderAbc(into: HTMLElement, abc: string, options?: Record<string, unknown>): unknown[];
  }

  const TUNE = ['X:1', 'M:4/4', 'L:1/4', 'K:C', 'C D E F | G A B c | c2 G2 | C4 |]'].join('\n');

  ComponentDemo.show({
    title: '谱库 abcjs',
    about:
      '把 ABC 记谱法写的谱画成五线谱的库，原样放在本站。它自己不画东西，要画谱的组件直接用它。',
    actions: [
      {
        label: '画一段谱',
        run: (into) => {
          const { ABCJS } = globalThis as unknown as { ABCJS: ScoreLibrary };
          into.replaceChildren();
          const score = document.createElement('div');
          into.append(score);
          return `${ABCJS.renderAbc(score, TUNE, { responsive: 'resize' }).length} 段谱`;
        },
      },
    ],
  });
}
