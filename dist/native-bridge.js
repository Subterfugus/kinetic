// No UI imports. The ChatGPT refresh worker can load the same code without loading the journal.
const cap = globalThis.Capacitor;
export const isNative = !!cap?.isNativePlatform?.();
export const call = (method, options = {}) => cap.nativePromise('KineticNative', method, options);

export const openExternal = url => call('openUrl', {url});
export const chatGPTStart = state => call('chatGPTStart', {state});
export const chatGPTWait = redirect => call('chatGPTWait', {redirect});
export const chatGPTKeys = () => call('chatGPTKeys');
export const chatGPTFile = options => call('chatGPTFile', options);
