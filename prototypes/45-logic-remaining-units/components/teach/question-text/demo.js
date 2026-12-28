"use strict";
// The question text's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '题目 question-text',
    about: '作答的地方摊开的题目：中文，下面是试卷原来的英文，小一点。它不能点，也不接命令；放不下时字会缩小一些。',
    component: 'question-text',
    place: 'top',
    input: {
        text: '写出下面每个音程的度数，例如 3 度、5 度。',
        gloss: 'Give the number of each of these intervals, e.g. 3rd, 5th.',
    },
});
