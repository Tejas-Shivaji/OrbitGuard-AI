import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

import {loadSnapshot} from './data/orbitalData';

const root = createRoot(document.getElementById('root')!);
const send = (type:string, fields:object) =>
  window.parent.postMessage({isStreamlitMessage:true, type:'streamlit:' + type, ...fields}, '*');

export function requestScreen(value: 'refresh'|'screen') {
  send('setComponentValue', {value, dataType:'json'});
}

window.addEventListener('message', event => {
  if (event.source !== window.parent || event.data?.type !== 'streamlit:render') return;
  const data = event.data.args.payload;
  loadSnapshot(data);
  root.render(<App key={data.epoch} />);
});
send('componentReady', {apiVersion:1});
send('setFrameHeight', {height:960});
