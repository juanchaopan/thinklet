// The sound component's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
  title: '声音 sound',
  about:
    '整页共用的一个声音输出，每次按下都把它叫醒；按钮按下时的“嗒”一声也是它发的。它自己不画东西。',
  actions: [
    {
      label: '嗒一声',
      run: () => {
        Sound.tap();
        return Sound.status();
      },
    },
    { label: '声音输出的状态', run: () => Sound.status() },
  ],
});
