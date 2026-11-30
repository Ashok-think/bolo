const {chromium} = require(process.env.BOLO_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const bind = process.env.BOLO_URL || 'http://127.0.0.1:8080';
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BOLO_CHROME || undefined,
    args:['--no-sandbox'],
  });
  try {
    const page = await browser.newPage({viewport:{width:390,height:850},isMobile:true,deviceScaleFactor:1,hasTouch:true});
    const errors = [], outbound=[];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(bind).origin) return route.continue();
      if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) return route.abort();
      outbound.push(route.request().url()); return route.abort();
    });
    await page.addInitScript(() => {
      class FakeRecognition {
        start(){ window.boloSpeech = this; this.onstart?.(); }
        stop(){}
        abort(){}
      }
      Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:FakeRecognition});
      Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
        cancel(){},
        getVoices(){ return []; },
        speak(utterance){ window.boloReadback = { text: utterance.text, lang: utterance.lang }; },
      }});
    });
    const speak = async v => {
      await page.getByRole('button',{name:'Speak',exact:true}).click();
      await page.evaluate(t => window.boloSpeech.onresult({results:[Object.assign([{transcript:t}],{isFinal:true})],resultIndex:0}),v);
      await page.getByRole('button',{name:'Stop',exact:true}).click();
      await page.getByRole('button',{name:'Apply command'}).click();
    };
    await page.goto(bind);
    await page.getByRole('heading',{name:'Speak an order. Know what’s owed.'}).waitFor();
    await speak('రవి కి మూడు షర్ట్లు ఒక్కొక్కటి 200 రూపాయలు అడ్వాన్స్ 300');
    assert.equal(await page.getByTestId('amount-due').textContent(),'₹300');
    await speak('అడ్వాన్స్ 200, 300 కాదు');
    assert.equal(await page.getByTestId('amount-due').textContent(),'₹400');
    await page.getByRole('button',{name:'Save invoice'}).click();
    await page.reload();
    await page.getByRole('button',{name:/రవి.*₹400 due/}).click();
    assert.equal(await page.getByTestId('amount-due').textContent(),'₹400');
    await speak('రవి బాకీ ఎంత?');
    assert.match(await page.getByRole('status').textContent(),/రవి: ₹400 due across 1 unpaid invoice/);
    await page.getByRole('button',{name:'Read result'}).click();
    const reading = await page.evaluate(() => window.boloReadback);
    assert.equal(reading.lang,'te-IN');
    assert.match(reading.text,/400 రూపాయలు/);
    await page.getByRole('button',{name:'Speak',exact:true}).click();
    await page.evaluate(() => window.boloSpeech.onresult({resultIndex:0,results:[Object.assign([
      {transcript:'రాజుకి ఇంకా ఎంత due ఉంది?'},{transcript:'రవికి ఇంకా ఎంత due ఉంది?'},
    ], {isFinal:true})]}));
    await page.getByRole('button',{name:'Stop',exact:true}).click();
    await page.getByRole('button',{name:'రవికి ఇంకా ఎంత due ఉంది?',exact:true}).click();
    await page.getByRole('button',{name:'Apply command'}).click();
    assert.match(await page.getByRole('status').textContent(),/రవి: ₹400 due/);
    await speak('రాజుకి ఇంకా ఎంత due ఉంది?');
    await page.getByText('Confirm which saved customer you meant:').waitFor();
    assert.match(await page.getByRole('status').textContent(),/No saved invoices matched/);
    await page.getByRole('button',{name:'రవి',exact:true}).click();
    assert.match(await page.getByRole('status').textContent(),/రవి: ₹400 due/);
    await page.getByRole('button',{name:'Speak',exact:true}).click();
    await page.evaluate(() => {
      window.boloSpeech.onresult({results:[Object.assign([{transcript:'రవి'}],{isFinal:false})],resultIndex:0});
      window.boloSpeech.onerror({error:'network'});
    });
    await page.getByRole('status').filter({hasText:/couldn’t finish/}).waitFor();
    assert.equal(await page.getByRole('textbox',{name:'Transcript or typed command'}).inputValue(),'రవి');
    assert.equal(await page.getByTestId('amount-due').textContent(),'₹400');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > window.innerWidth),false);
    assert.deepEqual(errors,[]); assert.deepEqual(outbound,[]);
    console.log('PASS browser no-env startup, simulated Telugu speech, 300→400 correction, save/reload, ledger query, network-error transcript, no outbound requests or page errors.');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode=1; });
