// ===============================
// VEYRA WALLET V4
// Address Book Engine
// ===============================

const CONTACT_KEY = "veyra.contacts.v2";

let contacts = [];

export function loadContacts() {
    try {
        contacts = JSON.parse(localStorage.getItem(CONTACT_KEY)) || [];
    } catch (e) {
        contacts = [];
    }
    return contacts;
}

export function saveContacts() {
    localStorage.setItem(CONTACT_KEY, JSON.stringify(contacts));
}

export function getContacts() {
    return contacts;
}

function uid() {
    return Date.now().toString(36) +
        Math.random().toString(36).substring(2);
}

export function addContact(data) {

    const contact = {

        id: uid(),

        name: data.name.trim(),

        address: data.address.trim(),

        note: data.note || "",

        favourite: false,

        createdAt: Date.now(),

        updatedAt: Date.now(),

        lastUsed: null

    };

    contacts.unshift(contact);

    saveContacts();

    return contact;

}

export function updateContact(id, data) {

    const contact = contacts.find(c => c.id === id);

    if (!contact) return false;

    contact.name = data.name.trim();

    contact.address = data.address.trim();

    contact.note = data.note || "";

    contact.updatedAt = Date.now();

    saveContacts();

    return true;

}

export function deleteContact(id) {

    contacts = contacts.filter(c => c.id !== id);

    saveContacts();

}

export function toggleFavourite(id) {

    const contact = contacts.find(c => c.id === id);

    if (!contact) return;

    contact.favourite = !contact.favourite;

    saveContacts();

}

export function markRecent(id) {

    const contact = contacts.find(c => c.id === id);

    if (!contact) return;

    contact.lastUsed = Date.now();

    saveContacts();

}

export function searchContacts(keyword = "") {

    keyword = keyword.toLowerCase();

    return contacts.filter(c =>

        c.name.toLowerCase().includes(keyword) ||

        c.address.toLowerCase().includes(keyword)

    );

}

export function sortedContacts() {

    return [...contacts].sort((a, b) => {

        if (a.favourite && !b.favourite) return -1;

        if (!a.favourite && b.favourite) return 1;

        return a.name.localeCompare(b.name);

    });

}

loadContacts();