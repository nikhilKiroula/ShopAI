// Imports a realistic product catalogue into the store.
//
//   npm run seed:real                  add products (existing names are skipped)
//   npm run seed:real -- --replace-dummy   also remove the old made-up seed products
//                                          (only ones that were never ordered)
//
// Sources:
//   - DummyJSON (https://dummyjson.com): ~190 products with real-looking names,
//     descriptions, brands, stock, ratings and hosted images. Prices there are
//     in USD, so they are converted to INR using USD_TO_INR (default 85).
//   - A small hand-written list of real books. Cover images come from Open
//     Library and the titles/ISBNs were checked against its catalogue.
//
// These are good demo-quality listings, NOT live market prices. Review prices
// and discounts in the admin panel before selling anything.
//
// Needs an admin user to exist (products are created on behalf of the admin).

import mongoose from "mongoose";
import dotenv from "dotenv";

import { Product } from "../src/models/product.model.js";
import { User } from "../src/models/user.model.js";
import { Order } from "../src/models/order.model.js";

dotenv.config();

const USD_TO_INR = Number(process.env.USD_TO_INR) || 85;
const REPLACE_DUMMY = process.argv.includes("--replace-dummy");
const DUMMYJSON_URL = "https://dummyjson.com/products?limit=0";

// DummyJSON category -> category used by this store.
// Categories not listed here (motorcycle, vehicle) are skipped.
const CATEGORY_MAP = {
    smartphones: "mobiles",
    "mobile-accessories": "mobiles",
    tablets: "electronics",
    laptops: "electronics",
    beauty: "beauty",
    "skin-care": "beauty",
    fragrances: "beauty",
    furniture: "home",
    "home-decoration": "home",
    "kitchen-accessories": "home",
    groceries: "groceries",
    "mens-shirts": "men's clothing",
    "mens-shoes": "men's clothing",
    tops: "women's clothing",
    "womens-dresses": "women's clothing",
    "womens-shoes": "women's clothing",
    "womens-bags": "women's clothing",
    "womens-jewellery": "jewelery",
    "mens-watches": "watches",
    "womens-watches": "watches",
    sunglasses: "accessories",
    "sports-accessories": "sports",
};

// Real books. Price is the list price in INR; edit freely in the admin panel.
const BOOKS = [
    ["9780735211292", "Atomic Habits", "James Clear", 799, 20, "An easy and proven way to build good habits and break bad ones, with practical strategies from one of the world's leading experts on habit formation."],
    ["9780062315007", "The Alchemist", "Paulo Coelho", 399, 15, "A magical fable about following your dream. Santiago, a shepherd boy, journeys from Spain to the Egyptian pyramids in search of treasure."],
    ["9781612680194", "Rich Dad Poor Dad", "Robert T. Kiyosaki", 499, 25, "What the rich teach their kids about money that the poor and middle class do not. A classic on financial education and independence."],
    ["9781455586691", "Deep Work", "Cal Newport", 699, 18, "Rules for focused success in a distracted world. Learn how to cultivate the ability to focus without distraction on cognitively demanding tasks."],
    ["9780857197689", "The Psychology of Money", "Morgan Housel", 449, 22, "Timeless lessons on wealth, greed and happiness, told through 19 short stories about how people think about money."],
    ["9780143130727", "Ikigai: The Japanese Secret to a Long and Happy Life", "Héctor García & Francesc Miralles", 399, 12, "Discover the Japanese concept of ikigai, a reason for being, and how it can help you live longer and find purpose."],
    ["9781585424337", "Think and Grow Rich", "Napoleon Hill", 349, 30, "The landmark bestseller on the thinking and habits behind personal achievement, based on interviews with hundreds of successful people."],
    ["9780062316110", "Sapiens: A Brief History of Humankind", "Yuval Noah Harari", 599, 20, "A sweeping history of our species, from the Stone Age to the twenty-first century, and how biology and history have defined us."],
    ["9780743273565", "The Great Gatsby", "F. Scott Fitzgerald", 299, 10, "The story of the mysteriously wealthy Jay Gatsby and his love for Daisy Buchanan: a portrait of the Jazz Age and the American Dream."],
    ["9780141439518", "Pride and Prejudice", "Jane Austen", 249, 10, "Jane Austen's beloved romance of manners, following Elizabeth Bennet and the proud Mr Darcy through misunderstandings and social expectations."],
    ["9780307474278", "The Da Vinci Code", "Dan Brown", 449, 15, "A murder in the Louvre leads Robert Langdon and Sophie Neveu into a race to uncover a secret hidden for centuries."],
].map(([isbn, name, author, price, discountPercent, description]) => ({
    name,
    description,
    brand: author,
    category: "books",
    price,
    discountPercent,
    stock: 50,
    images: [
        {
            url: `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`,
            publicId: `openlibrary-${isbn}`,
        },
    ],
}));

// Rounds a converted price to a natural-looking "x9" figure, e.g. 3,455 -> 3,459
const toRupees = (usd) => Math.max(Math.round((usd * USD_TO_INR) / 10) * 10 - 1, 49);

const fetchDummyJsonProducts = async () => {
    const response = await fetch(DUMMYJSON_URL);

    if (!response.ok) {
        throw new Error(`DummyJSON request failed with status ${response.status}`);
    }

    const { products } = await response.json();

    return products
        .filter((item) => CATEGORY_MAP[item.category])
        .map((item) => {
            const images = (item.images?.length ? item.images : [item.thumbnail])
                .filter(Boolean)
                .slice(0, 4)
                .map((url, index) => ({
                    url,
                    publicId: `dummyjson-${item.id}-${index}`,
                }));

            return {
                name: item.title,
                description: item.description,
                brand: item.brand,
                category: CATEGORY_MAP[item.category],
                price: toRupees(item.price),
                discountPercent: Math.min(Math.round(item.discountPercentage || 0), 90),
                stock: Math.max(item.stock ?? 0, 0),
                images,
                ratings: {
                    average: Math.round((item.rating || 0) * 10) / 10,
                    count: item.reviews?.length || 0,
                },
            };
        })
        .filter((product) => product.images.length > 0);
};

const removeDummySeedProducts = async () => {
    const dummyProducts = await Product.find({
        "images.publicId": /^seed-/,
    }).select("_id name");

    let removed = 0;
    let kept = 0;

    for (const product of dummyProducts) {
        const hasOrders = await Order.exists({ "items.product": product._id });

        if (hasOrders) {
            kept++;
            continue;
        }

        await Product.deleteOne({ _id: product._id });
        removed++;
    }

    console.log(`Old dummy products removed: ${removed}, kept (have orders): ${kept}`);
};

const seedRealProducts = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log("MongoDB connected");

        const admin = await User.findOne({ role: "admin" });

        if (!admin) {
            throw new Error(
                "No admin user found. Create an admin account first (set role to \"admin\" in the database)."
            );
        }

        if (REPLACE_DUMMY) {
            await removeDummySeedProducts();
        }

        console.log("Downloading products from DummyJSON...");
        const catalogue = [...(await fetchDummyJsonProducts()), ...BOOKS];

        let inserted = 0;
        let skipped = 0;
        const perCategory = {};

        for (const product of catalogue) {
            const exists = await Product.exists({ name: product.name });

            if (exists) {
                skipped++;
                continue;
            }

            await Product.create({ ...product, createdBy: admin._id });

            inserted++;
            perCategory[product.category] = (perCategory[product.category] || 0) + 1;
        }

        console.log(`\nProducts inserted: ${inserted}`);
        console.log(`Products skipped (name already exists): ${skipped}`);
        console.table(perCategory);
        console.log(`Prices converted at 1 USD = ₹${USD_TO_INR}`);
        console.log("Product seeding completed successfully");

        process.exit(0);
    } catch (error) {
        console.error("Product seeding failed:", error);
        process.exit(1);
    }
};

seedRealProducts();
