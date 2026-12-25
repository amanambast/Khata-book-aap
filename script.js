import { initializeApp } from
"https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
    getAuth,
    RecaptchaVerifier,
    signInWithPhoneNumber,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
    getFirestore,
    collection,
    addDoc,
    getDocs,
    doc,
    runTransaction,
    query,
    orderBy,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ADD YOUR FIREBASE CONFIGURATION
const firebaseConfig = {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_PROJECT.firebaseapp.com",
    projectId: "YOUR_PROJECT_ID",
    appId: "YOUR_APP_ID"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let confirmationResult;
let currentUser;
let selectedId;

const $ = id => document.getElementById(id);

window.sendOTP = async function() {
    try {
        const phone = $("phone").value.trim();

        if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
            alert("Enter number with country code, e.g. +919876543210");
            return;
        }

        if (!window.recaptchaVerifier) {
            window.recaptchaVerifier = new RecaptchaVerifier(
                auth,
                "recaptcha-container",
                { size: "normal" }
            );
        }

        confirmationResult = await signInWithPhoneNumber(
            auth,
            phone,
            window.recaptchaVerifier
        );

        alert("OTP sent successfully!");
    } catch(error) {
        alert(error.message);
    }
};

window.verifyOTP = async function() {
    try {
        if (!confirmationResult) {
            alert("Please request OTP first.");
            return;
        }

        await confirmationResult.confirm($("otp").value.trim());
        alert("Login successful!");
    } catch(error) {
        alert("Invalid OTP: " + error.message);
    }
};

onAuthStateChanged(auth, user => {
    currentUser = user;

    $("login").style.display = user ? "none" : "block";
    $("dashboard").style.display = user ? "block" : "none";
    $("transaction").style.display = "none";

    if(user) loadCustomers();
});

function userCollection(name) {
    return collection(db, "users", currentUser.uid, name);
}

window.addCustomer = async function() {
    const name = $("customerName").value.trim();
    const phone = $("customerPhone").value.trim();

    if(!name) {
        alert("Enter customer name");
        return;
    }

    try {
        await addDoc(userCollection("customers"), {
            name,
            phone,
            balance: 0,
            createdAt: serverTimestamp()
        });

        $("customerName").value = "";
        $("customerPhone").value = "";

        loadCustomers();
    } catch(error) {
        alert(error.message);
    }
};

async function loadCustomers() {
    const snapshot = await getDocs(userCollection("customers"));

    $("customerList").innerHTML = "";

    let due = 0;
    let paid = 0;

    snapshot.forEach(item => {
        const customer = item.data();

        due += Math.max(customer.balance || 0, 0);
        paid += Math.max(-(customer.balance || 0), 0);

        const div = document.createElement("div");
        div.className = "customer";

        const name = document.createElement("b");
        name.textContent = customer.name;

        const phone = document.createElement("p");
        phone.textContent = customer.phone || "";

        const balance = document.createElement("p");
        balance.textContent =
            "Balance: ₹" + (customer.balance || 0);

        div.append(name, phone, balance);

        div.onclick = () => openCustomer(item.id, customer.name);

        $("customerList").appendChild(div);
    });

    $("totalDue").textContent = "₹" + due;
    $("totalPaid").textContent = "₹" + paid;
}

window.openCustomer = async function(id, name) {
    selectedId = id;

    $("dashboard").style.display = "none";
    $("transaction").style.display = "block";
    $("selectedCustomer").textContent = name;

    await loadHistory();
};

window.addEntry = async function(type) {
    const amount = Number($("amount").value);

    if(!Number.isFinite(amount) || amount <= 0) {
        alert("Enter a valid amount");
        return;
    }

    const customerRef = doc(
        db, "users", currentUser.uid,
        "customers", selectedId
    );

    const entryRef = doc(
        collection(
            db, "users", currentUser.uid,
            "customers", selectedId, "entries"
        )
    );

    const change = type === "udhaar" ? amount : -amount;

    try {
        await runTransaction(db, async transaction => {
            const customer = await transaction.get(customerRef);

            if(!customer.exists()) {
                throw new Error("Customer not found");
            }

            const oldBalance = Number(customer.data().balance || 0);

            transaction.update(customerRef, {
                balance: oldBalance + change
            });

            transaction.set(entryRef, {
                type,
                amount,
                createdAt: serverTimestamp()
            });
        });

        $("amount").value = "";
        await loadHistory();
        await loadCustomers();

    } catch(error) {
        alert(error.message);
    }
};

async function loadHistory() {
    const customerRef = collection(
        db, "users", currentUser.uid,
        "customers", selectedId, "entries"
    );

    const snapshot = await getDocs(
        query(customerRef, orderBy("createdAt", "desc"))
    );

    $("history").innerHTML = "";

    snapshot.forEach(item => {
        const data = item.data();

        const div = document.createElement("div");
        div.className = "customer";

        div.textContent =
            (data.type === "udhaar" ? "Udhaar: " : "Jama: ") +
            "₹" + data.amount;

        $("history").appendChild(div);
    });

    const customer = await getDocs(userCollection("customers"));

    const selected = customer.docs.find(d => d.id === selectedId);

    if(selected) {
        $("balance").textContent =
            "₹" + selected.data().balance;
    }
}

window.backDashboard = function() {
    $("transaction").style.display = "none";
    $("dashboard").style.display = "block";
    loadCustomers();
};

window.logout = async function() {
    await signOut(auth);
    location.reload();
};
