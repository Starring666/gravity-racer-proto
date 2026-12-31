export function minHeap(){
  const items=[];
  return {
    get size(){return items.length},
    push(cost,id){
      let i=items.length;items.push(null);
      while(i){const j=(i-1)>>1;if(items[j].cost<=cost)break;items[i]=items[j];i=j}
      items[i]={cost,id};
    },
    pop(){
      const id=items[0].id,last=items.pop();
      if(items.length){
        let i=0;
        while(2*i+1<items.length){let j=2*i+1;if(j+1<items.length&&items[j+1].cost<items[j].cost)j++;
          if(items[j].cost>=last.cost)break;items[i]=items[j];i=j}
        items[i]=last;
      }
      return id;
    }
  };
}
