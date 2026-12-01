// On-ledger negative auth proof for the 2-of-3 admin (SCF #45 T2, D2.3).
// A payer account submits <fn> on <contract>; the admin appears only as an address-credentials
// auth entry signed by ONE key (AUTH_SIGNER_SECRET). The host rejects it on-ledger.
// Usage: npm i @stellar/stellar-sdk@17.4.0 && PAYER_SECRET=… AUTH_SIGNER_SECRET=… node authproof.js <contract> <fn> [wasm_hash_hex]

const sdk = require('@stellar/stellar-sdk');
const { rpc, Keypair, Operation, TransactionBuilder, Networks, xdr, authorizeEntry } = sdk;
const [contractId, fn, wasmHex] = process.argv.slice(2);
(async () => {
  const server = new rpc.Server('https://soroban-testnet.stellar.org');
  const payer = Keypair.fromSecret(process.env.PAYER_SECRET);
  const admin = Keypair.fromSecret(process.env.AUTH_SIGNER_SECRET); // key that signs the admin's auth entry
  const args = wasmHex ? [xdr.ScVal.scvBytes(Buffer.from(wasmHex, 'hex'))] : [];
  const mk = (auth) => Operation.invokeContractFunction({ contract: contractId, function: fn, args, auth });
  let acct = await server.getAccount(payer.publicKey());
  const draft = new TransactionBuilder(acct, { fee: '100', networkPassphrase: Networks.TESTNET }).addOperation(mk([])).setTimeout(120).build();
  const sim = await server.simulateTransaction(draft);
  if (rpc.Api.isSimulationError(sim)) { console.log('simulation error', sim.error); process.exit(1); }
  const latest = (await server.getLatestLedger()).sequence;
  const signed = [];
  for (const e of sim.result.auth) signed.push(await authorizeEntry(e, admin, latest + 60, Networks.TESTNET));
  console.log('auth entries', signed.length, '- signed only by the key in AUTH_SIGNER_SECRET');
  const data = sim.transactionData.setResources(40_000_000, 60_000, 20_000).setResourceFee(6_000_000).build();
  acct = await server.getAccount(payer.publicKey());
  const tx = new TransactionBuilder(acct, { fee: String(6_000_000 + 1000), networkPassphrase: Networks.TESTNET })
    .addOperation(mk(signed)).setSorobanData(data).setTimeout(120).build();
  tx.sign(payer);
  const sent = await server.sendTransaction(tx);
  console.log('send', sent.status, 'hash', sent.hash);
  if (sent.status !== 'PENDING') { console.log(JSON.stringify(sent).slice(0, 400)); return; }
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const g = await server.getTransaction(sent.hash);
    if (g.status !== 'NOT_FOUND') { console.log('on-ledger status', g.status, 'ledger', g.ledger); return; }
  }
  console.log('not found after 80 s');
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
