// ==========================================
// VEYRA TRANSACTION FLOW V2
// ==========================================

let mounted = false;

function createModal() {

    if (mounted) return;

    mounted = true;

    const html = `

<div id="transactionFlow" class="transaction-flow">

    <div class="flow-card">

        <div class="flow-logo">

            💎

        </div>

        <div id="flowTitle" class="flow-title">

            Processing Transaction

        </div>

        <div id="flowSubtitle" class="flow-subtitle">

            Please wait...

        </div>

        <div class="progress-track">

            <div
                id="flowProgress"
                class="progress-fill">
            </div>

        </div>

        <div
            id="flowPercent"
            class="progress-value">

            0%

        </div>

        <div
            id="flowStatus"
            class="flow-status">

            Initializing...

        </div>

    </div>

</div>

`;

    document.body.insertAdjacentHTML("beforeend", html);

}

export function showTransaction(title = "Processing Transaction") {

    createModal();

    const modal = document.getElementById("transactionFlow");

    modal.classList.add("show");

    document.getElementById("flowTitle").textContent = title;

}

export function hideTransaction(){

    document
        .getElementById("transactionFlow")
        ?.classList.remove("show");

}

export function setProgress(percent,status=""){

    document
        .getElementById("flowProgress")
        .style.width = percent+"%";

    document
        .getElementById("flowPercent")
        .textContent = percent+"%";

    if(status){

        document
            .getElementById("flowStatus")
            .textContent = status;

    }

}