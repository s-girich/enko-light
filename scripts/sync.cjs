const { execFileSync } = require('node:child_process');

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] }).trim();
}

function check(ok, message) {
  if (!ok) {
    console.error(message);
    process.exit(1);
  }
}

try {
  check(git('branch', '--show-current') === 'main', 'Синхронизация доступна в ветке main.');
  check(!git('status', '--porcelain'), 'Сначала проверьте и сохраните незакоммиченные изменения.');
  const project = /^(https:\/\/github\.com\/|git@github\.com:)s-girich\/enko-light(?:\.git)?$/i;
  for (const flags of [[], ['--push']]) {
    check(project.test(git('remote', 'get-url', ...flags, '--all', 'origin')), 'Проверьте адрес origin.');
  }
  git('fetch', 'origin', 'refs/heads/main');
  git('merge', '--ff-only', 'FETCH_HEAD');
  git('push', 'origin', 'refs/heads/main:refs/heads/main');
  const head = git('rev-parse', 'HEAD');
  check(git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] === head, 'Версии разошлись.');
  console.log('main синхронизирована с GitHub', head.slice(0, 10));
} catch (error) {
  console.error('Синхронизация прервана. Проверьте git status и доступ к GitHub.');
  process.exitCode = error.status || 1;
}
