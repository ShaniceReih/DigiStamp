type Segment={name:string;weight:number;position?:number}
export default function Wheel({prizes,color='#995F2F',paper='#E4D6A9',rotation=0}:{prizes:Segment[];color?:string;paper?:string;rotation?:number}) {
  const total=prizes.reduce((sum,prize)=>sum+prize.weight,0)||1
  const point=(angle:number)=>[120+105*Math.sin(angle*Math.PI/180),120-105*Math.cos(angle*Math.PI/180)]
  const ink=(hex:string)=>{
    const channels=hex.slice(1).match(/.{2}/g)?.map(value=>{const channel=parseInt(value,16)/255;return channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4})??[0,0,0]
    return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722>.179?'#241b15':'#ffffff'
  }
  return <figure className="wheel-figure"><svg viewBox="0 0 240 240" role="img" aria-label="Promotional prize wheel"><g className="wheel-disc" style={{transform:'rotate('+rotation+'deg)',transformOrigin:'120px 120px'}}>{prizes.map((prize,index)=>{
    const consumed=prizes.slice(0,index).reduce((sum,item)=>sum+item.weight,0)
    const start=consumed/total*360
    const end=(consumed+prize.weight)/total*360
    const from=point(start),to=point(end)
    const middle=(start+end)/2*Math.PI/180
    const fill=index%2?paper:color
    return <g key={index}><path d={'M120 120 L'+from.join(' ')+' A105 105 0 '+(end-start>180?1:0)+' 1 '+to.join(' ')+' Z'} fill={fill} stroke="#ffffff" strokeWidth="1"><title>{prize.name}</title></path>{end-start>=18&&<text x={120+74*Math.sin(middle)} y={125-74*Math.cos(middle)} fill={ink(fill)} textAnchor="middle">{index+1}</text>}</g>
  })}</g><circle cx="120" cy="120" r="24" fill="#FBF6E8" /><image href="/brand/digistamp-icon.svg" x="103" y="103" width="34" height="34" /><path d="M111 5 L129 5 L120 24 Z" fill="#622B14" /></svg><figcaption>Merchant-funded rewards · no paid spins.</figcaption></figure>
}
