'use strict';

// 只响应按住 Tab 后新按下的主键盘数字，不把长按重复事件当成第二次查询。
function counterKeys(keys){
  const slots=new Map([1,2,3,4,5,6].map(n=>[keys[n],n]));
  const held=new Set();
  let tab=false;
  return {
    down(e){
      const code=e.keycode;
      if(code===keys.Tab){
        if(!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) tab=true;
        return;
      }
      if(!slots.has(code) || held.has(code)) return;
      held.add(code);
      if(tab && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) return slots.get(code);
    },
    up(code){
      if(code===keys.Tab) tab=false;
      held.delete(code);
    }
  };
}

// 从当前行之后找下一位，末尾绕回首位。只跳过空位，保留没有达标克星的英雄。
function nextSlot(counters,current){
  for(let i=0;i<counters.length;i++){
    const index=(current+i)%counters.length;
    if(counters[index]) return index+1;
  }
  return 0;
}

module.exports={counterKeys,nextSlot};
