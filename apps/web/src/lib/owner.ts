interface Owner {
    /** The legal or business name, as on the Razorpay account. */
    name: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
}

/** Who runs Mantra, for the Contact page and the rules. All four are needed before plans go on sale. What is null is left out. */
export const OWNER: Owner = { name: null, email: null, phone: null, address: null };
