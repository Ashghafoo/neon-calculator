package com.neon.calculator;

import com.google.mlkit.common.MlKitException;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.common.model.RemoteModelManager;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions;
import com.google.mlkit.vision.digitalink.recognition.Ink;
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext;
import com.google.mlkit.vision.digitalink.recognition.WritingArea;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** On-device handwriting recognition with ML Kit Digital Ink. */
final class InkEngine {

    /** Receives a script call for the page. */
    interface Page {
        void run(String script);
    }

    private final Page page;
    private DigitalInkRecognitionModel model;
    private DigitalInkRecognizer recognizer;
    private boolean busy;

    InkEngine(Page page) {
        this.page = page;
    }

    private void status(String state) {
        page.run("NeonNative.emit('inkStatus'," + JSONObject.quote(state) + ")");
    }

    /** Makes sure the model is on the device, downloading it the first time. */
    synchronized void prepare() {
        if (recognizer != null) {
            status("ready");
            return;
        }
        if (model == null) {
            try {
                DigitalInkRecognitionModelIdentifier id =
                        DigitalInkRecognitionModelIdentifier.fromLanguageTag("en-US");
                if (id == null) {
                    status("unsupported");
                    return;
                }
                model = DigitalInkRecognitionModel.builder(id).build();
            } catch (MlKitException e) {
                status("unsupported");
                return;
            }
        }
        status("downloading");
        if (busy) {
            return;
        }
        busy = true;
        final RemoteModelManager manager = RemoteModelManager.getInstance();
        manager.isModelDownloaded(model)
                .addOnSuccessListener(present -> {
                    if (Boolean.TRUE.equals(present)) {
                        open();
                    } else {
                        manager.download(model, new DownloadConditions.Builder().build())
                                .addOnSuccessListener(done -> open())
                                .addOnFailureListener(e -> failed());
                    }
                })
                .addOnFailureListener(e -> failed());
    }

    private synchronized void open() {
        busy = false;
        recognizer = DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).build());
        status("ready");
    }

    private synchronized void failed() {
        busy = false;
        status("failed");
    }

    private void reply(int id, JSONArray candidates, String error) {
        page.run("NeonNative.emit('ink'," + id + ","
                + (candidates == null ? "null" : candidates.toString()) + ","
                + (error == null ? "null" : JSONObject.quote(error)) + ")");
    }

    /** @param json strokes as [[[x,y,t],...],...] */
    synchronized void recognize(int id, String json, float width, float height, String before) {
        if (recognizer == null) {
            reply(id, null, "Handwriting model is not ready");
            return;
        }
        Ink.Builder ink = Ink.builder();
        try {
            JSONArray strokes = new JSONArray(json);
            for (int i = 0; i < strokes.length(); i++) {
                JSONArray points = strokes.getJSONArray(i);
                Ink.Stroke.Builder stroke = Ink.Stroke.builder();
                for (int j = 0; j < points.length(); j++) {
                    JSONArray p = points.getJSONArray(j);
                    stroke.addPoint(Ink.Point.create((float) p.getDouble(0), (float) p.getDouble(1), p.getLong(2)));
                }
                ink.addStroke(stroke.build());
            }
        } catch (JSONException e) {
            reply(id, null, "Unreadable ink data");
            return;
        }
        RecognitionContext context = RecognitionContext.builder()
                .setPreContext(before == null ? "" : before)
                .setWritingArea(new WritingArea(width, height))
                .build();
        recognizer.recognize(ink.build(), context)
                .addOnSuccessListener(result -> {
                    JSONArray out = new JSONArray();
                    for (var candidate : result.getCandidates()) {
                        out.put(candidate.getText());
                    }
                    reply(id, out, null);
                })
                .addOnFailureListener(e -> reply(id, null, "Recognition failed"));
    }

    synchronized void close() {
        if (recognizer != null) {
            recognizer.close();
            recognizer = null;
        }
    }
}
