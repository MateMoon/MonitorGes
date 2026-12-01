import {runtime} from './harness.mjs';
let text='';for await(const chunk of process.stdin)text+=chunk;
const input=JSON.parse(text),r=runtime(input.at);
if(input.pilot)r.context.gesPrepareWeeklyPilot_();
console.log(JSON.stringify(input.weekly?r.weekly():r.request(input.request)));
