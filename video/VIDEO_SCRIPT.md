# M4 video script



## 1. The problem (1 min, tab 1)



> **SHOW:** GitHub README: title and the picture.

Hi, I'm Aditya Vardhan Sivalanka. This is my final portfolio for Deep Learning Applications, and the project is called Hearing the City.

Cities are good at measuring how loud they are. A decibel meter will tell you a street is at seventy-five. But it cannot tell you what is making that noise. Is it a drill, an engine left running, a siren, a dog? A person still has to listen for that.

So I built a system that listens to four seconds of sound and says which of ten common city sounds it is. It is for teaching and demonstrations, and it runs on an ordinary laptop with no internet, so the audio never leaves the machine.

I will go through the data, the model and the results, then run the application live, including unseen inputs and a case where it gets it wrong. Then the limits, the ethics, and what I would do next.



## 2. The data (2 min, tab 2)



> **SHOW:** Report, page 3: the class chart, Figure 1.

The data is UrbanSound8K: eight thousand seven hundred and thirty-two clips, each up to four seconds, cut from one thousand two hundred and ninety-seven real recordings on Freesound. There are ten classes: air conditioner, car horn, children playing, dog bark, drilling, engine idling, gun shot, jackhammer, siren and street music. The licence is Creative Commons non-commercial, which permits this educational use, and I do not redistribute the data.

I explored it before training, and it is messier than it sounds. There are eleven different sample rates, from eight to one hundred and ninety-two kilohertz. Most files are stereo, some are mono. In about a third of the clips the labelled sound is only in the background. The classes are uneven: car horn, gun shot and siren have fewer clips, so I used macro F1, which gives every class equal weight, instead of plain accuracy.

The most important decision was the split. The dataset has ten official folds. I trained on folds one to eight, used fold nine to make every choice, and kept fold ten for the test. A random split would be wrong, because slices of the same recording would land in both training and test, and the model would just recognise the recording. No recording is shared with the test fold.

For the CNN models each clip becomes a log-mel spectrogram, normalised with statistics from the training folds only. For the transformer it becomes sixteen kilohertz mono and a hundred and twenty-eight band filterbank, normalised the way the pretrained model expects. A spectrogram is a picture of sound: time across, pitch up, loudness as brightness. For augmentation I used time shifts, gain, noise, SpecAugment, mixup, and later a simulated room.



## 3. The model (2.5 min, tab 2)



> **SHOW:** Same report tab. Scroll to page 4: Table II, Table III. Page 5: training curves, Figure 2. Then Tab 3: the Colab notebook, a few seconds.

I built this in stages, and each stage had to beat the one before. First, baselines. Guessing the most common class scores a macro F1 of nearly zero. A classic recipe, MFCC features with a random forest, reaches about 0.75 on the test fold. That is the number a deep model has to beat.

In Milestone 2 I compared deep models on the validation fold. A WaveNet trained from scratch on raw audio reached 0.73. Pretrained networks with the backbone frozen did no better. Then I fine-tuned a ResNet18. Unfreezing it added 0.129 macro F1, and augmentation added another 0.036, up to 0.897. The curves show why: without augmentation the model is above ninety-nine percent training accuracy by epoch three, which is clear overfitting.

In Milestone 3 I moved to an Audio Spectrogram Transformer, or AST, pretrained on AudioSet, a huge collection of sounds. It cuts the spectrogram into small patches and lets every patch look at every other patch, the way transformers read text. It has about eighty-six million parameters, and I fine-tuned all of it with mixup, label smoothing and early stopping. On fold nine it reached 0.932, above every CNN and above BEATs. The best ensemble, AST plus BEATs, got 0.929, no better than AST alone, and every extra network costs time on the CPU. So I kept one model.

Then came the part that matters for a real application. In a simulated classroom, with a small speaker, a room echo and a fan, the clean model dropped from eighty-seven percent to sixty-two. So I trained again with those room effects, in two runs, and averaged the weights of the two runs into one network. That is called a model soup. It is as fast as a single model, and it is the one the application uses.



## 4. The results (2 min, tab 2)



> **SHOW:** Back to the report tab. Page 4: last row of Table III. Page 5: Table V. Page 6: Figures 4 and 5.

On the test fold, eight hundred and thirty-seven clips never used for training or for choosing the model, the deployed model gets ninety point four percent accuracy and a macro F1 of 0.912. The MFCC baseline got 0.748 and the best ResNet18 got 0.884.

The room training did what I wanted. Through the simulated classroom, accuracy on two hundred and sixty-three clips goes from sixty-two point four for the clean model to eighty-two point nine. This classroom is simulated, not a recording of a real room.

The confusion matrix shows where it fails. Air conditioner and engine idling swap clips, because both are steady humming. Drilling is sometimes heard as children playing or street music. The weakest class is siren. Its precision is one hundred percent, so when it says siren it is right, but recall is about seventy percent. Eighteen sirens were called dog bark, and all eighteen came from one quiet recording. Without that recording, fifty-three of the other fifty-five siren clips are correct.

Finally, confidence. If the top score is below fifty percent, the application says Not sure instead of guessing. On eighty sounds outside the ten classes it refuses about fifty-two percent, and it still answers ninety-one point six percent of real clips, with ninety-one percent of those correct. A higher threshold refuses more unknown sounds but also more real ones, so it is a trade-off.



## 5. Live demo (3.5 min, tab 4)



> **SHOW:** VS Code with the app folder open, terminal at the bottom, large text. Server NOT running.

Now the live demonstration. I run the application in two places: on my own laptop from VS Code, and in GitHub Codespaces in the browser. First, locally. I start it from the VS Code terminal.

> **DO:** In the VS Code terminal (Control and backtick) type this, press Enter, wait for 'Running on', then go to Tab 4 and reload:
SOUNDLAB_DEVICE=cpu .venv/bin/python app.py

The model loads once, and the server is now running on my laptop, using only the CPU.

> **DO:** Listen, Samples tab. Click Siren.

First a sample clip from the dataset: siren. The page shows the class, the confidence, all ten scores, and the filterbank the network actually read. This one comes from the dataset, so it is the easy case.

> **DO:** Upload tab: 1_unseen_esc50_dog_bark.wav

Now an unseen input. This clip comes from a different dataset, ESC-50, so the model never trained on it. It says dog bark with high confidence, and the time taken is shown next to it.

Next, the real microphone, in a real room. The ten-class model has no clap, snap or cough, so a second model, a general AudioSet network, names those everyday sounds.

> **DO:** Microphone tab. CLAP twice while it records. DO NOT TALK until the result shows, or it may say 'People talking'.

(Read out what the page shows.)

> **DO:** Record again. SNAP your fingers a few times. Stay silent.

(Read out what the page shows.)

> **DO:** Record again. COUGH. Stay silent.

(Read out what the page shows.)

And now a sound from my phone: a dog barking, played through the speaker into the microphone.

> **DO:** Record. Play the dog bark on the phone, close to the mic. Stay silent.

(Read out the class and the confidence, and say in your own words what you think of it.)

Now a failure, and it is a real one.

> **DO:** Upload tab: 2_failure_siren_heard_as_dogbark.wav

This clip is labelled siren, but the model says dog bark, with about seventy-nine percent confidence. It is wrong. The siren is faint and you mostly hear birds. The model has no bird class, so it picks the closest short animal call. The confidence is above the fifty percent threshold, so the Not sure rule does not catch it. This is the recording behind the eighteen siren errors. Training with background sirens, or adding an 'other' class, would help.

> **DO:** Upload tab: 4_invalid_input.txt

Last, an invalid input. A text file gives a clear error message, and the server keeps running.

> **DO:** VS Code terminal: show the request lines, then press Control and C.

The terminal shows each request, and the server stops cleanly.

> **DO:** Tab 5: the app running in GitHub Codespaces. Click one sample.

The same code also runs in GitHub Codespaces. This copy is running on a GitHub machine, not on my laptop. The setup file installs the requirements, downloads the model weights, checks them and starts the application, so anyone can try it with nothing installed.



## 6. Limitations and ethics (1.5 min, tab 2)



> **SHOW:** Report tab, scroll to page 7: Limitations and Ethics.

The limits, plainly. The model knows only ten city sounds and forces anything else into one of them unless the confidence is low. The classroom test is simulated. The two live microphone rules, People talking and a higher bar for children playing, are thresholds I set by hand, not tuned on recorded classrooms. The confidence is a softmax score, not a calibrated probability, so the model can be sure and wrong, as we saw. The training data is mostly outdoor recordings from North America, so it may do worse elsewhere. And the final scores come from one test fold and one training seed.

On ethics: a microphone can pick up speech. This application processes only the clip it is given, keeps nothing, and runs offline. It is not for safety use: a missed siren or gun shot could delay help, and the page says so. It could also be misused to listen in on neighbours. I used Claude to help write code and text, and the AI-use declaration in the report says what it was used for.



## 7. Conclusion (1 min, tab 1)



> **SHOW:** GitHub README: the links.

To sum up. A pretrained transformer beat every CNN and the classic baselines, with ninety point four percent on the test fold. The most useful thing I learned is that the benchmark hid the deployment problem: the same model lost about a quarter of its accuracy in a simulated classroom, and training with room effects recovered most of it. And saying Not sure is part of a good result, not a failure.

Next I would record and label real classroom and phone audio, add an 'other' class so unknown sounds have somewhere to go, run all ten folds with several seeds, and calibrate the confidence. The code, the notebooks and the report are linked in the description. Thank you for watching.

