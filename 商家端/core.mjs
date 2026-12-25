// 前后端共用的纯函数。norm、valid、dist 与根目录 app.js 口径一致，test.mjs 会核对 norm 和 valid 的源码。
export const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[＊×✕*]/g,'x').replace(/\s/g,'');
export const valid=p=>p.length===2&&p.every(Number.isFinite)&&p[0]>70&&p[0]<140&&p[1]>0&&p[1]<56;
const dx=lat=>111.32*Math.cos(lat*Math.PI/180);
export const dist=(a,b)=>Math.hypot((a[0]-b[0])*dx((a[1]+b[1])/2),(a[1]-b[1])*111.2);
export const speeds={walking:4.5,bicycling:12,driving:25};
export const eta=(km,mode,prep)=>Math.ceil(Math.max(km*1.3/speeds[mode]*60,prep||0)+2);
export const units=['颗','个','件','套','根','包','盒','箱','袋','瓶','斤','卷'];
export const FRESH=30*60000;
export const REPLY_WINDOW=120000;

// 「M3螺丝」拆成 m3 和 螺丝，都出现才算匹配，与整串规格不同时由买方核对。
export function tokens(q){
 return (q.normalize('NFKC').toLowerCase().replace(/[＊×✕*]/g,'x').match(/[\u3400-\u9fff]+|[^\s\u3400-\u9fff]+/g)||[]).slice(0,8)
}
export const matches=(matNorm,q)=>{const t=tokens(q);return !!t.length&&t.every(x=>matNorm.includes(x))};

export const industries=[
 {name:'五金与机械',items:[['M3×10 内六角螺丝','颗'],['M4 六角螺母','颗'],['608ZZ 轴承','个'],['2020 铝型材','根'],['3 mm 钻头','根']]},
 {name:'茶饮与咖啡',items:[['500 ml PET 杯','个'],['90 口径杯盖','个'],['珍珠粉圆 1 kg','包'],['冷藏鲜奶 950 ml','盒'],['意式拼配咖啡豆 1 kg','包']]},
 {name:'烘焙与甜品',items:[['高筋面粉 25 kg','袋'],['动物淡奶油 1 L','盒'],['无盐黄油 454 g','件'],['6 寸蛋糕盒','套'],['耐高糖干酵母 500 g','包']]},
 {name:'餐饮与快餐',items:[['750 ml 圆形打包碗','套'],['一次性筷子','包'],['大豆油 20 L','箱'],['外卖手提袋','包'],['一次性手套','盒']]},
 {name:'电子与创客',items:[['杜邦线 20 cm','包'],['XH2.54 接插件','套'],['Type-C 母座','个'],['0.8 mm 焊锡丝','卷'],['18650 电池座','个']]},
 {name:'服装与缝纫',items:[['YKK 5 号拉链','根'],['涤纶缝纫线','卷'],['四合扣 15 mm','套'],['松紧带 2 cm','卷'],['无纺衬布','卷']]},
 {name:'装修与木作',items:[['18 mm 多层板','件'],['自攻螺丝 4×30','盒'],['PVC 线管 20 mm','根'],['中性硅酮胶','瓶'],['砂纸 240 目','包']]},
 {name:'汽修与养护',items:[['5W-30 机油 4 L','瓶'],['H7 车灯灯泡','个'],['DOT4 刹车油','瓶'],['补胎胶条','包'],['12V 继电器','个']]},
 {name:'花艺与礼品',items:[['红玫瑰 20 支','包'],['花泥','箱'],['雾面包装纸','包'],['缎带 2.5 cm','卷'],['满天星','包']]},
 {name:'电商与打包',items:[['5 号纸箱','个'],['透明封箱胶带','卷'],['气泡膜 50 cm','卷'],['快递袋 28×42','包'],['热敏标签 100×150','卷']]},
 {name:'海鲜与水产',items:[['活虾','斤'],['碎冰','袋'],['泡沫保温箱','个'],['增氧泵','个'],['真空袋','包']]}
];
