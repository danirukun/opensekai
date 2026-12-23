# Blueprints

A Blueprint is a graph of nodes. When an event occurs, for example a hotkey, the Blueprint runs and changes the scene. The show file keeps the Blueprints. A show can have 8 Blueprints.

## Blueprint list

The list on the left side of the **Blueprints** panel shows the Blueprints of the show.

- **New blueprint** (the plus sign) adds an empty Blueprint.
- **Import blueprint** adds a Blueprint from a file.
- **Templates** adds a Blueprint that does a common task, for example **Camera Sway**.
- Double-click a name to rename the Blueprint.
- **Duplicate blueprint**, **Export blueprint**, and **Delete blueprint** show when you put the pointer on a row.
- **Enable** and **Disable** turn the Blueprint on or off. A disabled Blueprint does not run.

## Edit a graph

- Right-click the canvas, or click **Nodes** (the magnifying glass), to find and add a node.
- Drag from an output port to an input port to connect two nodes. Release a wire on empty canvas to find a node for it.
- Type a value in an input that has no wire.
- Select a node to see its settings at the right side.
- Click **Variables** to add values that the graph keeps.

The text next to the panel title shows a problem in the graph, if there is one. A graph with a problem continues to run its last correct version.

## Run and debug

Click **Run** to run a graph that starts with a manual event. Click **Debug output** to see the log of the Blueprints.

## Launch Prop

The **Launch Prop** node throws a prop at a character. The node is in the **Scene** group of the node list when the scene has a character and a prop with the Body **Dynamic** (see [Stage](stage.md#physics)). Its settings are:

- **Prop**: the prop to throw. The list shows the Dynamic props.
- **Character**: the target.
- **Bone**: **Head**, **Chest**, or **Hips**.
- **Speed (m/s)**: from 1 to 30. The default is 8.

When the node runs, the prop starts at its saved place and goes in an arc to that part of the character. If the speed is too low for the distance, the prop goes straight in the direction of the target and falls before it gets there.

These limits apply:

- The node aims at the place of the body part at the moment of the launch. If the character moves after the launch, the prop can miss.
- The node does not look for a different body part in the path. A prop that starts on the floor near the feet of the character touches the hips or a leg before it gets to the head, and those parts give no reaction. Put the prop where its path to the target is free: for example 2 m or more in front of the character.
- The target is a simple shape of the character. A prop passes through hair and skirts (see [Characters](characters.md#physics)).
- The node fails if the prop or the character is not in the scene, if the Body of the prop is not **Dynamic**, or if the character has no shapes (for example, **Collide** is off or the character is hidden). The text next to the panel title shows the reason, for example "Prop is not Dynamic". The other actions of that run do not apply.
- "Physics is not ready" shows when the node runs immediately after the first physical prop of the scene gets its Body. Run the graph again.

## Import from a link

A web page can have an `opensekai://` link to a Blueprint file. When you open the link, OpenSekai shows the name, the number of nodes, and the host of the file. Click **Import** to add the Blueprint. OpenSekai adds it disabled.
