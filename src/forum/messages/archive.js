	var timestamp = (message) => Date.parse(message.created_at) || 0;
	var serverId = (message) => message.id ?? message.max_id;
	var messageKey = (message) => serverId(message) !== void 0 ? `server:${serverId(message)}` : message.local_id ? `local:${message.local_id}` : `content:${JSON.stringify([
		message.sender_id,
		message.receiver_id,
		message.created_at,
		message.content
	])}`;
	function mergeMessages(previous, incoming) {
		const result = new Map(previous.map((message) => [messageKey(message), message]));
		for (const message of incoming) {
			const key = messageKey(message), id = serverId(message);
			if (id !== void 0 && !result.has(key)) {
				const echo = [...result.entries()].find(([, row]) => row.local_id && serverId(row) === void 0 && id > (row.after_id || 0) && row.sender_id === message.sender_id && row.receiver_id === message.receiver_id && row.content === message.content && Math.abs(timestamp(row) - timestamp(message)) < 3e5);
				if (echo) result.delete(echo[0]);
			}
			const fields = Object.fromEntries(Object.entries(message).filter(([, value]) => value !== void 0));
			result.set(key, {
				...result.get(key),
				...fields
			});
		}
		return [...result.values()].sort((a, b) => timestamp(a) - timestamp(b) || (serverId(a) || 0) - (serverId(b) || 0));
	}
	function createMessageArchive(account) {
		let opening, closed = false;
		function database() {
			return opening ||= new Promise((resolve, reject) => {
				const request = indexedDB.open("nspp-message-archive", 1);
				request.onupgradeneeded = () => {
					request.result.createObjectStore("messages", { keyPath: [
						"account",
						"peer",
						"key"
					] }).createIndex("thread", ["account", "peer"]);
					request.result.createObjectStore("contacts", { keyPath: ["account", "id"] }).createIndex("account", "account");
				};
				request.onsuccess = () => {
					if (closed) {
						request.result.close();
						reject(new Error("存档已关闭"));
						return;
					}
					request.result.onversionchange = () => request.result.close();
					resolve(request.result);
				};
				request.onerror = () => {
					opening = void 0;
					reject(new Error("本地消息存档不可用"));
				};
				request.onblocked = () => {
					reject(new Error("本地存档被其他页面占用，请关闭旧页面后重试"));
				};
			});
		}
		async function read(store, index, key) {
			const db = await database();
			return new Promise((resolve, reject) => {
				const transaction = db.transaction(store, "readonly");
				const request = transaction.objectStore(store).index(index).getAll(key);
				transaction.oncomplete = () => resolve(request.result);
				transaction.onabort = transaction.onerror = () => reject(new Error("读取本地消息存档失败"));
			});
		}
		const contacts = () => read("contacts", "account", account);
		const messages = async (peer) => (await read("messages", "thread", [account, peer])).map((row) => row.message).sort((a, b) => timestamp(a) - timestamp(b) || (serverId(a) || 0) - (serverId(b) || 0));
		async function merge(peer, name, incoming, mark) {
			const db = await database();
			return new Promise((resolve, reject) => {
				const transaction = db.transaction(["messages", "contacts"], "readwrite");
				const store = transaction.objectStore("messages"), peers = transaction.objectStore("contacts");
				const history = store.index("thread").getAll([account, peer]);
				const contact = peers.get([account, peer]);
				let ready = 0, merged = [];
				const write = () => {
					if (++ready !== 2) return;
					merged = mergeMessages(history.result.map((row) => row.message), incoming.filter((row) => row.sender_id === account && row.receiver_id === peer || row.sender_id === peer && row.receiver_id === account));
					if (mark) merged = merged.map((row) => row.receiver_id === account && (mark === "all" || mark.includes(serverId(row))) ? {
						...row,
						viewed: true
					} : row);
					const keys = new Set(merged.map(messageKey));
					for (const row of history.result) if (!keys.has(row.key)) store.delete([
						account,
						peer,
						row.key
					]);
					const oldMessages = new Map(history.result.map((row) => [row.key, JSON.stringify(row.message)]));
					for (const message of merged) {
						const key = messageKey(message);
						if (oldMessages.get(key) !== JSON.stringify(message)) store.put({
							account,
							peer,
							key,
							message
						});
					}
					const latest = merged.at(-1);
					const old = contact.result;
					if (latest) peers.put({
						account,
						id: peer,
						name: name || old?.name || `用户 ${peer}`,
						latest,
						unread: latest.receiver_id === account && (latest.viewed === 0 || latest.viewed === false)
					});
				};
				history.onsuccess = write;
				contact.onsuccess = write;
				transaction.oncomplete = () => resolve(merged);
				transaction.onabort = transaction.onerror = () => reject(new Error("保存本地消息失败，请检查浏览器存储空间"));
			});
		}
		async function mergeList(rows) {
			const groups = new Map();
			for (const row of rows) {
				if (row.sender_id !== account && row.receiver_id !== account) continue;
				const peer = row.sender_id === account ? row.receiver_id : row.sender_id;
				groups.set(peer, [...groups.get(peer) || [], row]);
			}
			for (const [peer, rows] of groups) {
				const newest = rows.at(-1);
				await merge(peer, newest.sender_id === account ? newest.receiver_name : newest.sender_name, rows);
			}
			return contacts();
		}
		return {
			contacts,
			messages,
			merge,
			mergeList,
			close: () => {
				closed = true;
				opening?.then((db) => db.close()).catch(() => {});
			}
		};
	}
