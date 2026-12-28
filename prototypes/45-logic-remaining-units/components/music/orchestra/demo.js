"use strict";
// The orchestra map's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '乐队图 orchestra',
    about: '从上往下看的弧形座位图：最下面是指挥台，几排弧形座位从前往后排开，排、组、座位和每个字都由输入给定。座位开始是虚线空框，工作流可以把名字放上座位并点亮这一排、沿一排画箭头比较顺序、亮起、聚光或贴字；屏幕较窄时镜头自动推近正在讲的座位。点一个座位或按方向键移动后回车会发出 point.tap。这里的排和座位名是演示示例。',
    component: 'orchestra',
    place: 'top',
    input: {
        words: { from: '高', to: '低', podium: '指挥' },
        rows: [
            {
                id: 'row-a',
                name: '一排',
                groups: [
                    {
                        seats: [
                            { id: 'a1', name: '一号位' },
                            { id: 'a2', name: '二号位' },
                            { id: 'a3', name: '三号位' },
                            { id: 'a4', name: '四号位' },
                        ],
                    },
                    {
                        seats: [{ id: 'a5', name: '侧位' }],
                    },
                ],
            },
            {
                id: 'row-b',
                name: '二排',
                groups: [
                    {
                        seats: [
                            { id: 'b1', name: '西一' },
                            { id: 'b2', name: '西二' },
                            { id: 'b3', name: '东一' },
                            { id: 'b4', name: '东二' },
                        ],
                    },
                ],
            },
            {
                id: 'row-c',
                name: '三排',
                groups: [
                    {
                        name: '左区',
                        seats: [
                            { id: 'c1', name: '南一' },
                            { id: 'c2', name: '南二' },
                        ],
                    },
                    {
                        name: '右区',
                        seats: [
                            { id: 'c3', name: '北一' },
                            { id: 'c4', name: '北二' },
                        ],
                    },
                ],
            },
        ],
    },
    commands: [
        { label: '放上二排西二', call: 'seat.take', value: 'b2' },
        { label: '放上一排二、三号位', call: 'seat.take', value: ['a2', 'a3'] },
        { label: '画一排顺序箭头', call: 'seat.order', value: { from: 'a1', to: 'a4' } },
        { label: '亮起二、三号位', call: 'point.highlight', value: ['a2', 'a3'] },
        { label: '贴上“高”“低”', call: 'point.label', value: { a2: '高', a3: '低' } },
        { label: '聚光三排', call: 'point.spotlight', value: ['c1', 'c2', 'c3', 'c4'] },
        { label: '取消聚光', call: 'point.spotlight', value: null },
        { label: '撤掉箭头', call: 'seat.order', value: null },
        { label: '清掉指点', call: 'point.clear' },
        { label: '清空全部座位', call: 'seat.clear' },
    ],
});
