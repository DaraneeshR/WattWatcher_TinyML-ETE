import json
import os
import subprocess
import zipfile

import numpy as np
import tensorflow as tf
from PIL import Image

os.chdir(os.path.dirname(os.path.abspath(__file__)))

DATA = "data"
ROOM = "room_images"  # room_images/person and room_images/no_person
COCO = "http://images.cocodataset.org"
SPLITS = ("val",)  # add "train" for the full set: 83k more images, 12.6 GB more download
URLS = {"annotations_trainval2014.zip": f"{COCO}/annotations/annotations_trainval2014.zip"}
URLS |= {f"{s}2014.zip": f"{COCO}/zips/{s}2014.zip" for s in SPLITS}
SIZE = 96
MIN_AREA = 0.005  # Visual Wake Words: a person box must cover > 0.5% of the image
ROOM_REPEAT = 20  # how many times each room image is seen per epoch
BATCH = 128
EPOCHS = 12


def download():
    os.makedirs(DATA, exist_ok=True)
    for name, url in URLS.items():
        path = f"{DATA}/{name}"
        if not os.path.exists(path):
            subprocess.run(["curl", "-L", "-C", "-", "-o", path + ".part", url], check=True)
            os.rename(path + ".part", path)


def load(f):
    im = Image.open(f)
    im.draft("RGB", (SIZE * 2, SIZE * 2))
    return np.asarray(im.convert("RGB").resize((SIZE, SIZE), Image.BILINEAR))


def vww_labels(split):
    with zipfile.ZipFile(f"{DATA}/annotations_trainval2014.zip") as z:
        coco = json.load(z.open(f"annotations/instances_{split}2014.json"))
    person = next(c["id"] for c in coco["categories"] if c["name"] == "person")
    images = {im["id"]: im for im in coco["images"]}
    labels = {im["file_name"]: 0 for im in coco["images"]}
    for a in coco["annotations"]:
        im = images[a["image_id"]]
        if a["category_id"] == person and a["bbox"][2] * a["bbox"][3] > MIN_AREA * im["width"] * im["height"]:
            labels[im["file_name"]] = 1
    return labels


def build_cache():
    if os.path.exists(f"{DATA}/vww_x.npy"):
        return
    labels = {s: vww_labels(s) for s in SPLITS}
    n = sum(len(l) for l in labels.values())
    x = np.lib.format.open_memmap(f"{DATA}/vww_x.tmp", "w+", np.uint8, (n, SIZE, SIZE, 3))
    y = np.zeros(n, np.uint8)
    i = 0
    for split in SPLITS:
        with zipfile.ZipFile(f"{DATA}/{split}2014.zip") as z:
            for name in z.namelist():
                base = os.path.basename(name)
                if base in labels[split]:
                    x[i] = load(z.open(name))
                    y[i] = labels[split][base]
                    i += 1
                    if i % 10000 == 0:
                        print(f"resized {i}/{n}", flush=True)
    assert i == n, f"expected {n} images, found {i}"
    x.flush()
    del x
    np.save(f"{DATA}/vww_y.npy", y)
    os.rename(f"{DATA}/vww_x.tmp", f"{DATA}/vww_x.npy")


def load_room():
    xs, ys = [], []
    for label, name in enumerate(("no_person", "person")):
        os.makedirs(f"{ROOM}/{name}", exist_ok=True)
        for f in sorted(os.listdir(f"{ROOM}/{name}")):
            xs.append(load(f"{ROOM}/{name}/{f}"))
            ys.append(label)
    return np.array(xs, np.uint8).reshape(-1, SIZE, SIZE, 3), np.array(ys, np.uint8)


download()
build_cache()
vww_x = np.load(f"{DATA}/vww_x.npy", mmap_mode="r")
vww_y = np.load(f"{DATA}/vww_y.npy")
room_x, room_y = load_room()
n = len(vww_y)
print(f"VWW: {n} images, {vww_y.mean():.1%} person. Room: {len(room_y)} images.")


def batch(idx):
    idx = np.sort(idx)
    v, r = idx[idx < n], idx[idx >= n] - n
    x = np.concatenate([vww_x[v], room_x[r]]).astype(np.float32) / 127.5 - 1
    return x, np.concatenate([vww_y[v], room_y[r]])


class Batches(tf.keras.utils.PyDataset):
    def __init__(self, idx):
        super().__init__()
        self.idx = idx

    def __len__(self):
        return -(-len(self.idx) // BATCH)

    def __getitem__(self, i):
        return batch(self.idx[i * BATCH:(i + 1) * BATCH])

    def on_epoch_end(self):
        np.random.shuffle(self.idx)


perm = np.random.default_rng(0).permutation(n)
val_idx, train_idx = perm[:n // 10], perm[n // 10:]
train_idx = np.concatenate([train_idx, np.tile(n + np.arange(len(room_y)), ROOM_REPEAT)])
np.random.shuffle(train_idx)

base = tf.keras.applications.MobileNet(
    input_shape=(SIZE, SIZE, 3), alpha=0.25, include_top=False, weights="imagenet", pooling="avg")
model = tf.keras.Sequential([base, tf.keras.layers.Dense(2, activation="softmax")])

augmented = tf.keras.Sequential([
    tf.keras.Input((SIZE, SIZE, 3)),
    tf.keras.layers.RandomFlip("horizontal"),
    tf.keras.layers.RandomTranslation(0.1, 0.1),
    tf.keras.layers.RandomZoom(0.1),
    tf.keras.layers.RandomBrightness(0.2, value_range=(-1, 1)),
    model,
])
steps = EPOCHS * -(-len(train_idx) // BATCH)
augmented.compile(
    tf.keras.optimizers.Adam(tf.keras.optimizers.schedules.CosineDecay(1e-3, steps)),
    "sparse_categorical_crossentropy", metrics=["accuracy"])
augmented.fit(Batches(train_idx), validation_data=Batches(val_idx), epochs=EPOCHS, verbose=2)
model.save("model.keras")


def representative():
    for i in train_idx[:500]:
        yield [batch(np.array([i]))[0]]


converter = tf.lite.TFLiteConverter.from_keras_model(model)
converter.optimizations = [tf.lite.Optimize.DEFAULT]
converter.representative_dataset = representative
converter.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
converter.inference_input_type = tf.int8
converter.inference_output_type = tf.int8
tflite = converter.convert()
with open("model.tflite", "wb") as f:
    f.write(tflite)
print(f"model.tflite: {len(tflite)} bytes")

# Accuracy of the quantized model on held-out images
interp = tf.lite.Interpreter(model_content=tflite)
interp.allocate_tensors()
inp, out = interp.get_input_details()[0], interp.get_output_details()[0]
scale, zero = inp["quantization"]
correct = 0
for i in val_idx[:3000]:
    x, y = batch(np.array([i]))
    interp.set_tensor(inp["index"], np.clip(np.round(x / scale + zero), -128, 127).astype(np.int8))
    interp.invoke()
    correct += interp.get_tensor(out["index"])[0].argmax() == y[0]
print(f"int8 accuracy on 3000 validation images: {correct / 3000:.1%}")
