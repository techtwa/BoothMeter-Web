class BoothMeterProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input.length > 0 && input[0] && input[0].length > 0) {
      // Copy first channel buffer so we can transfer it safely
      const chunk = new Float32Array(input[0]);
      this.port.postMessage(chunk, [chunk.buffer]);
    }
    return true;
  }
}

registerProcessor('boothmeter-processor', BoothMeterProcessor);
