// Local-only authorization server fixture shared by the unit and browser tests.
import {generateKeyPairSync, sign, createHash} from 'node:crypto';
export const digest = s => createHash('sha256').update(s).digest('base64url');
export const client = 'oaiapp_fake';
export const models = {models:[
  {slug:'gpt-test',display_name:'GPT Test',visibility:'list',supported_reasoning_levels:[{effort:'low'},{effort:'medium'},{effort:'high'},{effort:'xhigh'}]},
  {slug:'hidden',display_name:'Hidden',visibility:'hide'},
  {slug:'gpt-test-mini',display_name:'GPT Test mini',visibility:'list'}
]};
export function issuer() {
  const {publicKey,privateKey} = generateKeyPairSync('rsa',{modulusLength:2048});
  const keys = [{...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256',use:'sig'}];
  const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
  let n = 0;
  function grant(claims = {}, fields = {}) {
    const data = b64({alg:'RS256',kid:'test'}) + '.' + b64({iss:'https://auth.openai.com',aud:client,
      sub:'member',email:'member@example.com',exp:Math.floor(Date.now()/1000)+3600,...claims});
    n++;
    return {id_token:data + '.' + sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url'),
      access_token:'fake-access-' + n,refresh_token:'fake-refresh-' + n,token_type:'Bearer',expires_in:3600,
      scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',...fields};
  }
  // A refresh promises only the two tokens, so a test can leave any other field out.
  const refresh = (...omit) => {
    const answer = grant();
    for(const field of omit) delete answer[field];
    return answer;
  };
  return {keys,grant,refresh};
}
export const sse = events => events.map(data => 'event: ' + data.type + '\r\ndata: ' + JSON.stringify(data) + '\r\n\r\n').join('');
export const stream = text => sse([{type:'response.output_text.delta',delta:text.slice(0,6)},
  {type:'response.output_text.delta',delta:text.slice(6)},{type:'response.completed',response:{output:[]}}]);
