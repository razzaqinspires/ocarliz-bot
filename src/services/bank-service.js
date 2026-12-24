import { randomBytes } from 'node:crypto';

function makeId(prefix = 'BK') {
  return prefix + '-' + randomBytes(5).toString('hex').toUpperCase();
}
function integerAmount(value) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Jumlah koin harus bilangan bulat positif.');
  return amount;
}
function initialState() {
  return { version: 1, treasuryCoins: 0, accounts: {}, transactions: {}, ledger: [] };
}
async function updateRecord(db, key, updater, fallback) {
  if (typeof db.update === 'function') return db.update(key, updater, fallback);
  const current = db.get(key, structuredClone(fallback));
  const next = await updater(structuredClone(current));
  await db.set(key, next);
  return next;
}

export class BankService {
  constructor(databases, logger) {
    this.databases = databases;
    this.logger = logger;
    this.bankDb = databases.get('bank');
    this.economy = databases.get('economy');
    this.locks = new Map();
  }

  async #locked(key, task) {
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    this.locks.set(key, gate);
    await previous;
    try { return await task(); }
    finally {
      release();
      if (this.locks.get(key) === gate) this.locks.delete(key);
    }
  }

  async #state() {
    return this.bankDb.get('state', initialState());
  }

  async #mutateState(updater) {
    return updateRecord(this.bankDb, 'state', state => updater({ ...initialState(), ...(state || {}) }), initialState());
  }

  getWallet(userId) {
    const wallet = this.economy.get(String(userId), { coins: 0 });
    return Math.max(0, Number(wallet.coins) || 0);
  }

  async getAccount(userId) {
    const state = await this.#state();
    const account = state.accounts?.[String(userId)] || {};
    return {
      userId: String(userId),
      savingsCoins: Math.max(0, Number(account.savingsCoins) || 0),
      openedAt: account.openedAt || null,
      updatedAt: account.updatedAt || null
    };
  }

  async summary(userId) {
    const [account, state] = await Promise.all([this.getAccount(userId), this.#state()]);
    return {
      walletCoins: this.getWallet(userId),
      savingsCoins: account.savingsCoins,
      totalPersonalCoins: this.getWallet(userId) + account.savingsCoins,
      treasuryCoins: Math.max(0, Number(state.treasuryCoins) || 0)
    };
  }

  async #walletChange(userId, transactionId, amount, direction) {
    const id = String(userId);
    const updated = await updateRecord(this.economy, id, wallet => {
      const next = { ...(wallet || { coins: 0 }) };
      const markers = Array.isArray(next.bankTransactionIds) ? next.bankTransactionIds : [];
      if (markers.includes(transactionId)) return next;
      const coins = Math.max(0, Number(next.coins) || 0);
      if (direction === 'debit' && coins < amount) {
        throw new Error('Koin tidak cukup. Saldo tersedia: ' + coins.toLocaleString('id-ID') + ' koin.');
      }
      next.coins = direction === 'debit' ? coins - amount : coins + amount;
      next.bankTransactionIds = [...markers, transactionId].slice(-500);
      return next;
    }, { coins: 0 });
    return Math.max(0, Number(updated?.coins) || 0);
  }

  async #prepare(transaction) {
    return this.#mutateState(state => {
      if (state.transactions[transaction.id]) return state;
      state.transactions[transaction.id] = {
        ...transaction,
        status: 'prepared',
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      return state;
    });
  }

  #appendLedger(state, transaction) {
    state.ledger = Array.isArray(state.ledger) ? state.ledger : [];
    if (state.ledger.some(entry => entry.id === transaction.id)) return;
    state.ledger.push({
      id: transaction.id,
      type: transaction.type,
      userId: transaction.userId,
      amount: transaction.amount,
      description: transaction.description || '',
      createdAt: transaction.createdAt || Date.now()
    });
    state.ledger = state.ledger.slice(-1000);
  }

  async #settle(transactionId) {
    return this.#mutateState(state => {
      const transaction = state.transactions[transactionId];
      if (!transaction || ['completed', 'charged'].includes(transaction.status)) return state;
      if (transaction.type === 'deposit') {
        const account = state.accounts[transaction.userId] || { savingsCoins: 0, openedAt: Date.now() };
        account.savingsCoins = Math.max(0, Number(account.savingsCoins) || 0) + transaction.amount;
        account.updatedAt = Date.now();
        state.accounts[transaction.userId] = account;
        transaction.status = 'completed';
      } else if (transaction.type === 'withdraw') {
        transaction.status = 'completed';
      } else if (transaction.type === 'store_purchase') {
        state.treasuryCoins = Math.max(0, Number(state.treasuryCoins) || 0) + transaction.amount;
        transaction.status = 'charged';
      }
      transaction.updatedAt = Date.now();
      this.#appendLedger(state, transaction);
      state.transactions[transactionId] = transaction;
      return state;
    });
  }

  async deposit(userId, amount) {
    const coins = integerAmount(amount);
    await this.recoverPending();
    return this.#locked(String(userId), async () => {
      const id = makeId('DEP');
      const transaction = {
        id, type: 'deposit', userId: String(userId), amount: coins,
        description: 'Setor koin dari wallet ke tabungan'
      };
      await this.#prepare(transaction);
      try {
        const walletBalance = await this.#walletChange(userId, id, coins, 'debit');
        await this.#settle(id);
        const account = await this.getAccount(userId);
        return { transactionId: id, amount: coins, walletBalance, savingsBalance: account.savingsCoins };
      } catch (error) {
        const wallet = this.economy.get(String(userId), { coins: 0 });
        const markers = Array.isArray(wallet?.bankTransactionIds) ? wallet.bankTransactionIds : [];
        if (!markers.includes(id)) {
          await this.#mutateState(state => {
            const current = state.transactions[id];
            if (current?.status === 'prepared') {
              current.status = 'rejected'; current.reason = error.message; current.updatedAt = Date.now();
            }
            return state;
          });
        } else {
          this.logger?.error?.({ err: error, transactionId: id }, 'Bank settlement deferred; transaction will be recovered idempotently');
        }
        throw error;
      }
    });
  }

  async withdraw(userId, amount) {
    const coins = integerAmount(amount);
    await this.recoverPending();
    return this.#locked(String(userId), async () => {
      const id = makeId('WDR');
      const transaction = {
        id, type: 'withdraw', userId: String(userId), amount: coins,
        description: 'Tarik koin tabungan ke wallet'
      };
      await this.#mutateState(state => {
        const account = state.accounts[String(userId)] || { savingsCoins: 0, openedAt: Date.now() };
        const savings = Math.max(0, Number(account.savingsCoins) || 0);
        if (savings < coins) throw new Error('Saldo tabungan tidak cukup. Saldo bank: ' + savings.toLocaleString('id-ID') + ' koin.');
        account.savingsCoins = savings - coins;
        account.updatedAt = Date.now();
        state.accounts[String(userId)] = account;
        state.transactions[id] = { ...transaction, status: 'prepared', createdAt: Date.now(), updatedAt: Date.now() };
        return state;
      });
      try {
        const walletBalance = await this.#walletChange(userId, id, coins, 'credit');
        await this.#settle(id);
        const account = await this.getAccount(userId);
        return { transactionId: id, amount: coins, walletBalance, savingsBalance: account.savingsCoins };
      } catch (error) {
        const wallet = this.economy.get(String(userId), { coins: 0 });
        const markers = Array.isArray(wallet?.bankTransactionIds) ? wallet.bankTransactionIds : [];
        if (!markers.includes(id)) {
          await this.#mutateState(state => {
            const current = state.transactions[id];
            if (current?.status === 'prepared') {
              const account = state.accounts[String(userId)] || { savingsCoins: 0 };
              account.savingsCoins = (Number(account.savingsCoins) || 0) + coins;
              account.updatedAt = Date.now();
              state.accounts[String(userId)] = account;
              current.status = 'rejected'; current.reason = error.message; current.updatedAt = Date.now();
            }
            return state;
          });
        } else {
          this.logger?.error?.({ err: error, transactionId: id }, 'Bank withdrawal settlement deferred for recovery');
        }
        throw error;
      }
    });
  }

  async chargeStore(userId, sku, amount, itemName) {
    const coins = integerAmount(amount);
    await this.recoverPending();
    return this.#locked(String(userId), async () => {
      const id = makeId('SHOP');
      await this.#prepare({
        id, type: 'store_purchase', userId: String(userId), sku: String(sku),
        itemName: String(itemName || sku), amount: coins,
        description: 'Pembelian skin ' + String(itemName || sku)
      });
      try {
        const walletBalance = await this.#walletChange(userId, id, coins, 'debit');
        await this.#settle(id);
        const state = await this.#state();
        return {
          transactionId: id,
          amount: coins,
          walletBalance,
          treasuryBalance: Number(state.treasuryCoins) || 0
        };
      } catch (error) {
        await this.#mutateState(state => {
          const current = state.transactions[id];
          if (current?.status === 'prepared') {
            current.status = 'rejected'; current.reason = error.message; current.updatedAt = Date.now();
          }
          return state;
        });
        throw error;
      }
    });
  }

  async completeStorePurchase(transactionId) {
    return this.#mutateState(state => {
      const transaction = state.transactions[String(transactionId)];
      if (transaction?.status === 'charged') {
        transaction.status = 'completed';
        transaction.completedAt = Date.now();
        transaction.updatedAt = Date.now();
      }
      return state;
    });
  }

  async pendingStorePurchases() {
    const state = await this.#state();
    return Object.values(state.transactions || {}).filter(item =>
      item.type === 'store_purchase' && item.status === 'charged'
    );
  }

  async transaction(id) {
    const state = await this.#state();
    return state.transactions[String(id)] || null;
  }

  async history(userId, limit = 10) {
    const state = await this.#state();
    return (state.ledger || []).filter(entry => entry.userId === String(userId))
      .slice(-Math.max(1, Math.min(50, Number(limit) || 10))).reverse();
  }

  async treasuryLedger(limit = 20) {
    const state = await this.#state();
    return {
      treasuryCoins: Math.max(0, Number(state.treasuryCoins) || 0),
      transactions: (state.ledger || []).filter(entry => entry.type === 'store_purchase')
        .slice(-Math.max(1, Math.min(100, Number(limit) || 20))).reverse()
    };
  }

  async recoverPending() {
    const state = await this.#state();
    const pending = Object.values(state.transactions || {}).filter(item => item.status === 'prepared');
    for (const transaction of pending) {
      const wallet = this.economy.get(transaction.userId, { coins: 0 });
      const markers = Array.isArray(wallet?.bankTransactionIds) ? wallet.bankTransactionIds : [];
      if (transaction.type === 'withdraw') {
        await this.#walletChange(transaction.userId, transaction.id, transaction.amount, 'credit');
        await this.#settle(transaction.id);
      } else if (markers.includes(transaction.id)) {
        await this.#settle(transaction.id);
      } else {
        await this.#mutateState(current => {
          const item = current.transactions[transaction.id];
          if (item?.status === 'prepared') {
            item.status = 'cancelled';
            item.updatedAt = Date.now();
            item.reason = 'Recovery: wallet transaction was not applied.';
          }
          return current;
        });
      }
    }
    const stillPending = pending.length;
    if (stillPending) this.logger?.info?.({ recoveredTransactions: stillPending }, 'Bank transaction recovery completed');
  }
}
