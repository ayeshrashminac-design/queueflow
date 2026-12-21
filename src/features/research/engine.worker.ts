import { simulate, type Config } from './engine'
self.onmessage = (event: MessageEvent<Config>) => {
  try { self.postMessage({ result: simulate(event.data) }) }
  catch { self.postMessage({ error: 'Could not run the simulation.' }) }
}

