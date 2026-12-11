const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
};

export function shortAddr(addr) {
  if (!addr || addr.length < 10) return String(addr || '');
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function banner() {
  console.log(`${C.cyan}${C.bold}============================================================${C.reset}`);
  console.log(`${C.cyan}${C.bold}   RAX Finance Reward Center Automation                     ${C.reset}`);
  console.log(`${C.gray}   Target: https://app.rax.finance/rewards/#rewards         ${C.reset}`);
  console.log(`${C.cyan}${C.bold}============================================================${C.reset}\n`);
}

export function walletHeader(index, total, address) {
  console.log(`${C.bold}${C.blue}[${index}/${total}]${C.reset} ${C.bold}${shortAddr(address)}${C.reset} ${C.gray}(${address})${C.reset}`);
}

export function info(label, msg) {
  console.log(`  ${C.cyan}•${C.reset} ${C.gray}${label.padEnd(16)}${C.reset} ${msg}`);
}

export function ok(label, msg) {
  console.log(`  ${C.green}✓${C.reset} ${C.gray}${label.padEnd(16)}${C.reset} ${C.green}${msg}${C.reset}`);
}

export function warn(label, msg) {
  console.log(`  ${C.yellow}!${C.reset} ${C.gray}${label.padEnd(16)}${C.reset} ${C.yellow}${msg}${C.reset}`);
}

export function fail(label, msg) {
  console.log(`  ${C.red}✗${C.reset} ${C.gray}${label.padEnd(16)}${C.reset} ${C.red}${msg}${C.reset}`);
}

export function printSummary(results) {
  console.log(`\n${C.cyan}${C.bold}========================= SUMMARY ==========================${C.reset}`);
  const header = `${'Wallet'.padEnd(15)} ${'CheckIn'.padEnd(10)} ${'Streak'.padEnd(8)} ${'Boxes'.padEnd(7)} ${'Tasks'.padEnd(10)} ${'Status'}`;
  console.log(`${C.bold}${header}${C.reset}`);
  console.log(`${C.gray}${'-'.repeat(60)}${C.reset}`);
  for (const r of results) {
    const statusColor = r.error ? C.red : C.green;
    const statusText = r.error ? `ERR: ${r.error.slice(0, 20)}` : 'OK';
    console.log(
      `${shortAddr(r.address).padEnd(15)} ` +
      `${(r.checkIn || '-').padEnd(10)} ` +
      `${String(r.streak ?? '-').padEnd(8)} ` +
      `${String(r.boxes ?? '-').padEnd(7)} ` +
      `${String(r.tasksDone ?? '-').padEnd(10)} ` +
      `${statusColor}${statusText}${C.reset}`
    );
  }
  console.log(`${C.cyan}${C.bold}============================================================${C.reset}`);
}
