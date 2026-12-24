# Characters

A character shows a VRM model in the scene. A scene can have two characters.

## Add a character

1. Click **Add asset** and select **Character**.
2. In the **Model** row of the Properties column, select a VRM file.

OpenSekai loads the model in the background. A progress bar shows the load stage.

To use a different model, select a different file in the **Model** row.

## Expressions

The **Expressions** section shows the expressions of the VRM model. Use the switch of an expression to turn it on or off. Click the arrow next to an expression to see its settings:

- **Layer**: the layer of the expression.
- **Fade (s)**: the time that the expression takes to fade in and fade out.
- **Suppress tracking**: when the expression is on, tracking does not move the selected parts (**Blink**, **Mouth**, or **Brow**).

## Meshes

The **Meshes** section shows the mesh parts of the model. Clear the check box of a part to hide it. For example, you can hide a hat or a coat.

## Debug

The **Debug** section is the last section. It starts folded. It shows what the loaded VRM file contains:

- The VRM version, the generator, the glTF version, the size, and the SHA-256 of the file.
- The glTF extensions of the file. An extension that the file requires has the mark *required*.
- The meta data of the model (for example the name, the authors, and the license) and the counts of nodes, meshes, materials, textures, bones, expressions, and spring bones.
- For the material that you select: its profile, its extensions, the alpha mode, the cull, and for a lilToon material its lilToon version, shader variant, and queue. Its textures, with the size and the color space. Its properties, with a search field.
- The load warnings of the file.

Click **Copy JSON** to copy all of this data to the clipboard.

## Tracking

The **Tracking** section connects the character to tracking sources:

- **Idle animation**: the character stands with the hands down and a small chest sway, or plays an imported VRMA clip, when no source moves it. **Idle source** chooses Builtin or a clip. **Import animation** adds a `.vrma` file.
- **Body source**, **Face source**, and **Fingers source**: the tracking source for each part.
- **Tracked Body Parts**: the parts that tracking moves. A part that is off shows the idle pose.
- **Body Movement Intensity**: how much the body follows the source.
- **Set up tracking**: opens the tracking guide.

See [Motion capture](motion-capture.md) for the tracking sources and the guide.

## Physics

The **Physics** section has two settings.

**Collide** is on by default. When it is on, the Dynamic props of the scene collide with the character: a ball bounces off the head, and an arm that moves pushes a ball. Clear the check box to let props pass through the character. See [Stage](stage.md#physics) for the physics settings of a prop.

**Reaction** sets how much the character moves when a prop hits it. The setting shows when Collide is on. Its range is 0 to 2, and the default is 1. With 1, a ball of 1 kg that hits the head at 8 m/s turns the head back about 20°, and the pose is back in less than 1 second. With 0, the character does not react. The tracking and the animation of the character continue during a reaction: the reaction is added to the pose. A VMC sender sends the pose with the reaction. When you join a room, the pose that you send also has the reaction.

These limits apply:

- The character has simple shapes for the head, the neck, the body, the arms, the hands, the legs, and the feet. A prop passes through hair, ears, and skirts.
- Only the upper body reacts: the spine, the chest, the neck, the head, the arms, and the hands. A hit on the hips, a leg, or a foot gives no reaction. The character does not fall and does not take a step.
- Only a hit gives a reaction. A prop that comes at less than 1 m/s, a prop that lies on the character, and a prop that the character pushes give no reaction.
- The reaction has a maximum. A part of the body turns 30° at most (spine, chest, and neck) or 45° at most (head, arms, and hands). For a hit on the head, a ball of 1 kg at 8 m/s is near the maximum: a heavier or a faster prop gives about the same reaction, and a lighter prop gives less. A very fast prop (15 m/s or more) can touch the neck and the head at the same time. When the neck has the larger contact, the reaction uses the light neck and is much smaller (about 4°).
- The size of the reaction changes with the scale of the character. A small character reacts more, and a large character needs a heavier prop. In a test with a ball of 1 kg at 8 m/s, a character at scale 0.5 turned its neck to the maximum of 30°, and a character at scale 1.5 turned it about 4°. With a ball of 10 kg, the character at scale 1.5 turned it about 15°.
- When you clear Collide, hide the character, or change its model during a reaction, the pose goes back in one frame. When you set Reaction to 0 during a reaction, the pose goes back in about 0.2 seconds.
- A hit on a hand or on an arm turns the hand far, because the hand is small: about 30° for a ball of 1 kg.
- A ball that bounces on the character can hit it two times.
- While the character reacts, a very heavy prop that lies on an arm pushes the arm down. In a test, a box of 1000 kg (the maximum of Mass) did this, and a box of 3 kg did not.
- A Blueprint that reads the pose of the character gets the pose without the reaction.
- A character collides only with Dynamic props. It does not collide with a Fixed prop or with the floor.
- A hidden character does not collide.
- A character that jumps to a new place (more than 0.1 m at one time) does not throw the props at that place.
