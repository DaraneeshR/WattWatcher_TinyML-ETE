import os

import tensorflow as tf

os.chdir(os.path.dirname(os.path.abspath(__file__)))
data = open("model.tflite", "rb").read()

interp = tf.lite.Interpreter(
    model_content=data,
    experimental_op_resolver_type=tf.lite.experimental.OpResolverType.BUILTIN_WITHOUT_DEFAULT_DELEGATES)
interp.allocate_tensors()
for name, d in (("input", interp.get_input_details()[0]), ("output", interp.get_output_details()[0])):
    scale, zero = d["quantization"]
    print(f"{name}: shape {d['shape'].tolist()}, {d['dtype'].__name__}, scale {scale}, zero point {zero}")
print("ops:", sorted({op["op_name"] for op in interp._get_ops_details()}))

rows = [", ".join(f"0x{b:02x}" for b in data[i:i + 12]) for i in range(0, len(data), 12)]
with open("model_data.h", "w") as f:
    f.write("#pragma once\n\n")
    f.write(f"const unsigned int model_data_len = {len(data)};\n")
    f.write("alignas(8) const unsigned char model_data[] = {\n  " + ",\n  ".join(rows) + "\n};\n")
print(f"model_data.h: {len(data)} bytes")
