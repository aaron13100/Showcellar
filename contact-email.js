/* Writes the contact address into the page, so the served files never contain it. */
document.querySelectorAll("[data-contact]").forEach((place) => {
    const address = place.dataset.contact.split(".").map(atob).join("@");
    const link = document.createElement("a");
    link.href = ["mail", "to:"].join("") + address;
    link.textContent = address;
    place.replaceChildren(link);
});
